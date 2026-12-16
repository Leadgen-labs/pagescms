"use client";

import { useEffect, useState } from "react";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type Template = { name: string; text: string };
type Settings = {
  instructions: string;
  revision: number;
  templates: Template[];
  suggestions: { id: string; instruction: string }[];
};

export async function botRequest<T>(url: string, payload: object): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.data) throw new Error(json?.message || "Bota se nepodařilo načíst.");
  return json.data;
}
function useBotUrl() {
  const { config } = useConfig();
  return config?.repo?.startsWith("webs-obsah-")
    ? "/api/" + config.owner + "/" + config.repo + "/" + encodeURIComponent(config.branch) + "/webs-bot"
    : "";
}

export function BotSettings({ onDirty }: { onDirty: (value: boolean) => void }) {
  const { t } = useLanguage();
  const url = useBotUrl();
  const [values, setValues] = useState<Settings>();
  const [dismiss, setDismiss] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let alive = true;
    setValues(undefined);
    setDismiss([]);
    if (url)
      botRequest<Settings>(url, { op: "settings" })
        .then((data) => {
          if (alive) setValues(data);
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);
  if (!values) return null;
  const { instructions, templates, revision, suggestions } = values;
  const update = (patch: Partial<Settings>) => {
    setValues({ ...values, ...patch });
    setNotice("");
    onDirty(true);
  };
  const change = (index: number, patch: Partial<Template>) =>
    update({ templates: templates.map((v, i) => (i === index ? { ...v, ...patch } : v)) });
  return (
    <form
      id="pokyny-pro-bota"
      className="cms-well mt-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
          setValues(
            await botRequest<Settings>(url, { op: "save", settings: { instructions, templates, revision, dismiss } }),
          );
          setDismiss([]);
          onDirty(false);
          setNotice(t("Pokyny byly uloženy.", "Instructions saved."));
        } catch (error) {
          setNotice((error as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <section className="cms-panel space-y-4 p-4 sm:p-5">
        <h2 className="text-base font-semibold">{t("Pokyny pro bota", "Bot instructions")}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            "Platí jen pro tento web. Zůstanou uložené i po smazání chatu. Nevkládejte hesla ani osobní údaje.",
            "These apply to this website and remain after chat deletion. Do not enter passwords or personal data.",
          )}
        </p>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <label className="block space-y-2 text-sm">
            {t("Jak má bot psát", "Writing guidelines")}
            <Textarea
              className="min-h-28"
              maxLength={3000}
              placeholder={t(
                "Například zákazníkům vykáme a používáme krátké věty.",
                "For example, use a formal tone and short sentences.",
              )}
              value={instructions}
              onChange={(e) => update({ instructions: e.target.value })}
            />
          </label>
          {suggestions
            .filter((s) => !dismiss.includes(s.id))
            .map((s) => (
              <div key={s.id} className="space-y-2 rounded-lg border p-3 text-sm">
                <strong>{t("Navržený pokyn", "Suggested instruction")}</strong>
                <p className="whitespace-pre-wrap break-words">{s.instruction}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={instructions.length + s.instruction.length + 1 > 3000}
                    onClick={() => {
                      update({ instructions: [instructions, s.instruction].filter(Boolean).join("\n") });
                      setDismiss([...dismiss, s.id]);
                    }}
                  >
                    {t("Přidat do pokynů", "Add to instructions")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      update({});
                      setDismiss([...dismiss, s.id]);
                    }}
                  >
                    {t("Zamítnout", "Dismiss")}
                  </Button>
                </div>
              </div>
            ))}
          <h3 className="text-sm font-medium">{t("Šablony zadání", "Request templates")}</h3>
          {templates.map((item, index) => (
            <div key={index} className="space-y-2 rounded-lg border p-3">
              <Input
                required
                maxLength={80}
                aria-label={t("Název šablony", "Template name")}
                value={item.name}
                placeholder={t("Název šablony", "Template name")}
                onChange={(e) => change(index, { name: e.target.value })}
              />
              <Textarea
                required
                maxLength={2500}
                aria-label={t("Zadání", "Request")}
                value={item.text}
                placeholder={t("Text, který se vloží do chatu", "Text to insert in chat")}
                onChange={(e) => change(index, { text: e.target.value })}
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => update({ templates: templates.filter((_, i) => i !== index) })}
              >
                {t("Odebrat šablonu", "Remove template")}
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={templates.length >= 12}
              onClick={() => update({ templates: [...templates, { name: "", text: "" }] })}
            >
              {t("Přidat šablonu", "Add template")}
            </Button>
            <Button type="submit">{t("Uložit pokyny a šablony", "Save instructions and templates")}</Button>
          </div>
        </fieldset>
        {notice && (
          <p role="status" className="text-sm">
            {notice}
          </p>
        )}
      </section>
    </form>
  );
}

export function BotSuggestion() {
  const url = useBotUrl();
  const { t } = useLanguage();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let alive = true;
    setEnabled(false);
    if (url)
      botRequest<{ available: boolean }>(url, { op: "available" })
        .then((data) => {
          if (alive) setEnabled(data.available);
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);
  if (!enabled) return null;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Button className="m-3 self-end" variant="outline" type="button" onClick={() => setOpen(true)}>
        {t("Navrhnout pokyn pro bota", "Suggest a bot instruction")}
      </Button>
      <SheetContent className="w-full space-y-4 overflow-auto p-5 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{t("Navrhnout pokyn pro bota", "Suggest a bot instruction")}</SheetTitle>
          <SheetDescription>
            {t("Návrh musí schválit správce webu.", "A site manager must approve the suggestion.")}
          </SheetDescription>
        </SheetHeader>
        <Textarea
          aria-label={t("Pokyn", "Instruction")}
          maxLength={500}
          disabled={busy}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button
          disabled={!text.trim() || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await botRequest(url, { op: "suggest", suggestion: text });
              setText("");
              setNotice(t("Návrh byl předán správci.", "Suggestion sent to manager."));
            } catch (error) {
              setNotice((error as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("Předat správci", "Send to manager")}
        </Button>
        <p role="status">{notice}</p>
      </SheetContent>
    </Sheet>
  );
}
