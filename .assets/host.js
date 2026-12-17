const protocol = "webs-customer-report-v1";
const status = document.querySelector("#status");
const frame = document.querySelector("iframe");
const confirm = document.querySelector("#confirm");
const cs = document.documentElement.lang === "cs";
const t = (czech, english) => cs ? czech : english;
const denied = () => ({ status: 400, data: { error: t("Odeslání bylo zrušeno.", "The action was canceled.") } });
const cancelled = () => ({ ...denied(), data: { ...denied().data, code: "delivery_cancelled" } });
const offline = () => ({ status: 503, data: { error: t("Doručení je dočasně nedostupné.", "Delivery is temporarily unavailable.") } });

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export async function start(token, session, resumePage) {
  const uuid = /^[a-f0-9-]{36}$/;
  if (window.top !== window || (token ? !/^wr1_[a-f0-9-]{36}_[a-f0-9]{64}$/.test(token) : !uuid.test(session))) return;
  const lifetime = new AbortController();
  const pending = new Map();
  const sending = new Set();
  let connection;
  let generation = 0;
  let page, pages, stageOrigin;
  let nextFocus;
  let sessionAt = 0;

  async function request(input) {
    try {
      const response = await fetch("/customer-report", {
        method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { "content-type": "application/json",
          ...(token ? { authorization: "Bearer " + token } : { "x-webs-review-session": session }),
        },
        body: JSON.stringify(input),
        signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(25_000)]),
      });
      return { status: response.status, data: await response.json() };
    } catch { return offline(); }
  }

  function invalidate() {
    token = "";
    nextFocus = undefined;
    history.replaceState(null, "", location.pathname);
    lifetime.abort();
    connection?.port.postMessage({ revoked: true });
    connection?.port.close();
    pending.clear();
    sending.clear();
    render();
    status.textContent = t("Pozvánka už neplatí. Otevřete aktuální odkaz ze zprávy.", "This invitation is unavailable. Open the current link from your message.");
  }

  const opened = await request({ op: "open", ...(resumePage && !token ? { page: resumePage } : {}) });
  if (opened.status !== 200) {
    if (opened.status === 403) invalidate();
    else status.textContent = offline().data.error;
    return;
  }
  page = opened.data.page;
  pages = opened.data.pages;
  stageOrigin = new URL(page).origin;
  session = opened.data.session;
  token = "";

  function render() {
    confirm.replaceChildren();
    const groups = new Map();
    for (const job of pending.values()) {
      if (job.batch) groups.set(job.batch.id, (groups.get(job.batch.id) ?? 0) + 1);
    }
    const ready = [...pending].filter(([, job]) => !job.batch || groups.get(job.batch.id) === job.batch.size);
    confirm.hidden = document.hidden || !ready.length;
    frame.inert = !confirm.hidden;
    if (confirm.hidden) return;
    const heading = element("h2", t("Potvrďte doručení připomínek", "Confirm report delivery"));
    heading.id = "confirm-title";
    confirm.append(heading);
    const list = document.createElement("ol");
    for (const [, { input }] of ready) {
      const entry = document.createElement("li");
      if (input.op === "remove") entry.append(element("strong", t("Odstranit přiložený snímek", "Remove attached screenshot")));
      else {
        const url = new URL(input.report.context.preview.url);
        entry.append(element("strong", input.report.title), element("small", url.pathname), element("p", input.report.description));
        if (input.report.image) {
          const image = document.createElement("img");
          image.alt = t("Snímek k odeslání", "Screenshot to attach");
          image.src = "data:image/png;base64," + input.report.image.png;
          entry.append(image);
        }
      }
      list.append(entry);
    }
    const ids = ready.map(([id]) => id);
    const send = element("button", t(`Potvrdit (${ids.length})`, `Confirm (${ids.length})`));
    const cancel = element("button", t("Zpět na seznam", "Back to reports"));
    send.onclick = () => void choose(ids, true);
    cancel.onclick = () => void choose(ids, false);
    const actions = document.createElement("div");
    actions.className = "confirm-actions";
    actions.append(send, cancel);
    confirm.append(list, actions);
  }

  async function choose(ids, send) {
    const active = connection;
    if (!active || document.hidden || !document.hasFocus() || lifetime.signal.aborted) return;
    for (const id of ids) {
      const job = pending.get(id);
      if (!job) continue;
      pending.delete(id);
      if (!send || job.expires <= Date.now()) {
        active.port.postMessage({ id, reply: cancelled() });
        continue;
      }
      sending.add(id);
      void request(job.input).then(reply => {
        sending.delete(id);
        if (active !== connection) return;
        if (reply.status === 403) invalidate();
        else active.port.postMessage({ id, reply });
      });
    }
    render();
    if (confirm.hidden) frame.focus();
  }

  async function receive(active, { data }) {
    if (active !== connection || lifetime.signal.aborted || typeof data?.id !== "string" ||
        !/^[a-f0-9-]{36}$/.test(data.id) || !data.payload) return;
    const { id, payload } = data;
    const reply = value => {
      if (active !== connection) return;
      if (value.status === 403) invalidate();
      else active.port.postMessage({ id, reply: value });
    };
    const input = { op: payload.op, proof: active.proof };
    if (payload.op === "navigate") {
      if (active.navigating || !pages.includes(payload.page) || pending.size || sending.size) return reply(denied());
      const focus = payload.focus;
      if (focus && (typeof focus.preview?.url !== "string" ||
          !URL.canParse(focus.preview.url) ||
          new URL(focus.preview.url).pathname !== new URL(payload.page).pathname ||
          typeof focus.build !== "string")) return reply(denied());
      active.navigating = true;
      const result = await request({ ...input, page: payload.page });
      if (active !== connection) return;
      if (result.status !== 200) {
        active.navigating = false;
        status.textContent = t("Tuto stránku teď nelze otevřít v anotacích.", "This page is unavailable for annotation.");
        return reply(result);
      }
      nextFocus = focus && { page: result.data.page, context: focus };
      reply(result);
      launch(result.data.page, result.data.launch);
      return;
    }
    if (payload.op === "draft-list") return reply(await request(input));
    if (payload.op === "previous-review") return reply(await request(input));
    if (payload.op === "previous-image") return reply(await request({ ...input, id: payload.id }));
    if (payload.op === "draft-delete") return reply(await request({ ...input, id: payload.id }));
    if (payload.op === "draft-save") return reply(await request({ ...input, draft: payload.draft }));
    if (payload.op === "destination" || payload.op === "session") {
      if (Date.now() - sessionAt < 30_000) return reply({ status: 200, data: active.bootstrap });
      const value = await request({ ...input, op: "session" });
      if (value.status === 200) sessionAt = Date.now();
      return reply(value);
    }
    if (payload.op === "status") {
      if (!Array.isArray(payload.ids) || payload.ids.length < 1 || payload.ids.length > 30 ||
          !payload.ids.every(value => typeof value === "string" && /^[a-f0-9-]{36}$/.test(value))) return reply(denied());
      return reply(await request({ ...input, ids: payload.ids }));
    }
    if (pending.has(id) || sending.has(id)) return;
    if (pending.size + sending.size >= 30) return reply(denied());
    if (payload.op === "submit") {
      const report = payload.report;
      if (typeof report?.title !== "string" || typeof report.description !== "string" ||
          report.title.length > 140 || report.description.length > 4000 ||
          (report.image !== null && (!report.image || report.image.confirmed !== true || typeof report.image.png !== "string" ||
            report.image.png.length > 900_000 || !/^[a-z0-9+/=]+$/i.test(report.image.png)))) return reply(denied());
      const { destination: ignored, ...scopedReport } = report;
      input.report = scopedReport;
    } else if (payload.op === "remove" && typeof payload.id === "string" && /^[a-f0-9-]{36}$/.test(payload.id)) {
      input.id = payload.id;
    } else return;
    try {
      if (JSON.stringify(input).length > 924_000) return reply(denied());
    } catch { return reply(denied()); }
    const batch = payload.batch;
    if (batch && (payload.op !== "submit" || !uuid.test(batch.id) ||
        !Number.isInteger(batch.size) || batch.size < 1 || batch.size > 30)) return reply(denied());
    pending.set(id, { input, batch, expires: Date.now() + 110_000 });
    render();
    if (!confirm.hidden) confirm.querySelector("button")?.focus();
  }

  window.addEventListener("message", async event => {
    if (event.source !== frame.contentWindow || event.origin !== stageOrigin ||
        event.data?.protocol !== protocol || event.data.generation !== generation ||
        typeof event.data.proof !== "string" || event.data.proof.length > 1024 ||
        connection || lifetime.signal.aborted) return;
    const proof = event.data.proof;
    const atLoad = generation;
    const result = await request({ op: "session", proof });
    if (generation !== atLoad || lifetime.signal.aborted || connection) return;
    if (result.status === 403) return invalidate();
    if (result.status !== 200) {
      status.textContent = offline().data.error;
      return;
    }
    const { port1, port2 } = new MessageChannel();
    const active = { port: port1, bootstrap: result.data, proof };
    connection = active;
    sessionAt = Date.now();
    port1.onmessage = event => void receive(active, event);
    const focus = nextFocus?.page === result.data.preview.url ? nextFocus.context : undefined;
    nextFocus = undefined;
    frame.contentWindow.postMessage({ protocol, generation, bootstrap: result.data, focus }, stageOrigin, [port2]);
    status.textContent = t("Tužkou označíte místo na stránce.", "Use the pencil to mark a spot on the page.");
  });

  frame.addEventListener("load", () => {
    connection?.port.close();
    pending.clear();
    sending.clear();
    render();
    sessionAt = 0;
    connection = undefined;
    status.textContent = t("Anotace jsou dostupné na stránce z pozvánky.", "Annotations are available on the page from the invitation.");
    frame.contentWindow.postMessage({ protocol, generation: ++generation }, stageOrigin);
  });
  window.addEventListener("pagehide", invalidate, { once: true });
  document.addEventListener("visibilitychange", render);
  const clock = setInterval(() => {
    if (lifetime.signal.aborted) return clearInterval(clock);
    let changed = false;
    for (const [id, job] of pending) {
      if (job.expires > Date.now()) continue;
      pending.delete(id);
      connection?.port.postMessage({ id, reply: cancelled() });
      changed = true;
    }
    if (changed) render();
  }, 1000);

  function launch(page, value) {
    history.replaceState({ websReview: session, websReviewPage: page }, "", location.pathname);
    const form = document.createElement("form");
    form.method = "post";
    form.action = page;
    form.target = frame.name;
    const grant = document.createElement("input");
    grant.type = "hidden";
    grant.name = "launch";
    grant.value = value;
    form.append(grant);
    document.body.append(form);
    form.submit();
    form.remove();
  }
  launch(page, opened.data.launch);
}
