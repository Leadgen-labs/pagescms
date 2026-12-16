"use client";

import { McpConnector } from "@/components/webs/management-guide";
import { useLanguage } from "@/contexts/language-context";

export default function Page() {
  const { language, t } = useLanguage();
  const en = language === "en";
  return <section className="mx-auto w-full max-w-3xl space-y-5 p-4 wrap-anywhere">
    <h1 className="text-2xl font-semibold">{"MCP server"}</h1>
    <McpConnector />
    <article className="cms-panel cms-overview-panel space-y-4">
      <h2 className="font-semibold">{t("Propojení zvládnete v pár krocích", "Connect in a few steps")}</h2>
      <ul style={{ paddingLeft: "20px", fontSize: "15px", lineHeight: "24px" }}>
            <li style={{ marginBottom: "16px" }}>
              <strong>{"Claude:"}</strong>{" "}<strong>{"Customize → Connectors → + Add → Add custom connector."}</strong>{" "}
              {en ? "Enter Mobilut as the name, paste the address and complete the connection. In your chat, enable it via " : "Zadejte název Mobilut, vložte adresu a dokončete připojení. V chatu ho zapněte přes "}<strong>{"+ → Connectors."}</strong>{" "}
              <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp" className="underline" target="_blank" rel="noreferrer">{en ? "Guide" : "Návod"}</a>
            </li>
            <li style={{ marginBottom: "16px" }}>
              <strong>{"ChatGPT:"}</strong>{" "}{en ? "Open " : "Otevřete "}<a href="https://chatgpt.com/plugins" className="underline" target="_blank" rel="noreferrer">{"Plugins"}</a><strong>{" → + → Add custom MCP server."}</strong>{" "}
              {en ? "Enter Mobilut as the name, paste the address, select " : "Zadejte název Mobilut, vložte adresu, vyberte "}<strong>{"OAuth"}</strong>{en ? " and complete the connection. In your chat, select " : " a dokončete připojení. V chatu vyberte "}<strong>{"@Mobilut."}</strong>{" "}
              {en ? "Availability depends on your account. " : "Dostupnost závisí na vašem účtu. "}<a href="https://developers.openai.com/plugins/deploy/connect-chatgpt" className="underline" target="_blank" rel="noreferrer">{en ? "Guide" : "Návod"}</a>
            </li>
            <li>
              <strong>{"Gemini:"}</strong>{" "}{en ? "Custom MCP connections are being rolled out. Check " : "Podpora vlastních MCP propojení se postupně zpřístupňuje. V "}<strong>{"Settings → Connected Apps"}</strong>{en ? " for the " : " si zkontrolujte, jestli už máte možnost "}<strong>{"Add a custom app"}</strong>{en ? " option. If it’s available, paste the Mobilut connector address and complete the connection. " : ". Pokud ano, vložte adresu konektoru Mobilut a dokončete připojení. "}<a href="https://support.google.com/gemini/answer/17209137?hl=en" className="underline" target="_blank" rel="noreferrer">{en ? "Guide and current availability" : "Návod a aktuální dostupnost"}</a>
            </li>
          </ul>
      <p>{t("Přihlaste se stejným e-mailem, na který přišla pozvánka, a zadejte ověřovací kód z e-mailu.", "Sign in with the address that received your invitation and enter the verification code from your email.")}</p>
    </article>
  </section>;
}
