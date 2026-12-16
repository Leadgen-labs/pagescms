import * as React from "react";
import { Body, Button, Container, Head, Heading, Html, Img, Link, Preview, Section, Text } from "@react-email/components";
import { getBaseUrl } from "@/lib/base-url";
import type { InvitationLocale } from "@/lib/invitation-email";

const paragraph: React.CSSProperties = { fontSize: "16px", lineHeight: "25px", margin: "16px 0" };
const linkStyle: React.CSSProperties = { color: "#5b21b6", textDecoration: "underline" };

export const InviteEmailTemplate = ({ repoName, inviteUrl, locale = "cs", language = locale, accessGranted = false, client = false, role = "manager" }: {
  email: string;
  repoName: string;
  inviteUrl: string;
  invitedByName?: string;
  invitedByUrl?: string;
  locale?: InvitationLocale;
  language?: InvitationLocale;
  accessGranted?: boolean;
  client?: boolean;
  role?: "manager" | "editor" | "reader";
}) => {
  const en = language === "en";
  const baseUrl = getBaseUrl();
  const host = new URL(baseUrl).host;
  return (
    <Html lang={language}>
      <Head />
      <Preview>{client ? (en ? "Review your company details and accept the invitation." : "Zkontrolujte firemní údaje a přijměte pozvánku.") : role === "reader" ? (en ? "View website content in Mobilut." : "Prohlédněte si obsah webu v Mobilutu.") : en ? "Open the admin to manage your website." : "Otevřete administraci a spravujte svůj web."}</Preview>
      <Body style={{ backgroundColor: "#f4f2ea", color: "#18181b", fontFamily: "Arial, sans-serif", margin: "0", padding: "16px 8px" }}>
        <Img src={new URL("/images/mobilut-email.png", baseUrl).href} alt="Mobilut" width="147" height="39" style={{ display: "block", margin: "8px auto 24px" }} />
        <Container style={{ backgroundColor: "#ffffff", width: "100%", maxWidth: "560px", margin: "0 auto", padding: "28px 20px", borderRadius: "16px" }}>
          <Text style={paragraph}>{en ? "Hello," : "Dobrý den,"}</Text>
          <Text style={paragraph}>
            {client
              ? en ? <>We’ve prepared <strong>{repoName}</strong> for you in Mobilut. Sign in with this email address, review your company details and confirm the launch of your website.</> : <>připravili jsme pro Vás web <strong>{repoName}</strong> v Mobilutu. Přihlaste se tímto e-mailem, zkontrolujte firemní údaje a potvrďte spuštění webu.</>
              : role !== "manager" ? <>{en ? "Your access to " : "získáváte přístup k webu "}<strong>{repoName}</strong> {en ? "in Mobilut." : "v Mobilutu."} {role === "reader"
                ? en ? "As a reader, you can view content in the admin and via MCP." : "Jako čtenář si můžete obsah prohlížet v administraci i přes MCP."
                : en ? "As an editor, you can edit and publish pages, posts and media without deleting them." : "Jako editor můžete upravovat a zveřejňovat stránky, články a média. Mazání je vyhrazeno správcům."}</>
              : en ? <>You now have access to manage <strong>{repoName}</strong> in Mobilut = a secure website you can manage from your phone.</> : <>právě jsme vám zpřístupnili správu webu <strong>{repoName}</strong> v nástroji Mobilut = bezpečný web, který můžete spravovat i z mobilu.</>}
          </Text>
          <Section style={{ margin: "24px 0" }}>
            <Button href={inviteUrl} style={{ backgroundColor: "#009869", color: "#ffffff", fontSize: "16px", fontWeight: 700, lineHeight: "24px", padding: "14px 20px", borderRadius: "8px", textAlign: "center" }}>
              {client ? (en ? "Review details and accept invitation" : "Zkontrolovat údaje a přijmout pozvánku") : en ? (accessGranted ? "Open the admin" : "Accept invitation and open the admin") : (accessGranted ? "Otevřít administraci" : "Přijmout pozvánku a otevřít administraci")}
            </Button>
          </Section>
          {client ? <Text style={paragraph}>{en ? "The link is valid for seven days. If the details are incorrect, please contact the Mobilut team before accepting." : "Odkaz platí sedm dní. Pokud údaje nesouhlasí, kontaktujte před potvrzením tým Mobilutu."}</Text> : <>
          <Section style={{ backgroundColor: "#f4f2ea", padding: "16px", borderRadius: "10px" }}>
            <Heading as="h2" style={{ margin: "0", fontSize: "16px", lineHeight: "24px" }}>{role === "reader"
              ? en ? "✨ EXPLORE YOUR WEBSITE FROM YOUR AI CHAT" : "✨ PROHLÍŽEJTE SI WEB PŘÍMO ZE SVÉHO AI CHATU"
              : en ? "✨ MANAGE YOUR WEBSITE FROM YOUR AI CHAT" : "✨ SPRAVUJTE WEB PŘÍMO ZE SVÉHO AI CHATU"}</Heading>
            <Text style={{ ...paragraph, margin: "8px 0 0" }}>{role === "reader"
              ? en ? "Connect Mobilut to your AI assistant via MCP. Ask it to summarize an article or find information on a page. Your access is read-only. Find the guide under MCP server in the admin." : "Propojte Mobilut s vaším AI asistentem přes MCP. Můžete ho požádat o shrnutí článku nebo vyhledání informací na stránkách. I přes MCP máte přístup pouze ke čtení. Návod najdete v administraci v menu MCP server."
              : role === "editor"
              ? en ? "Connect Mobilut to your AI assistant via MCP. Prepare posts and edit pages with AI. You confirm publication. Find the guide under MCP server in the admin." : "Propojte Mobilut s vaším AI asistentem přes MCP. S pomocí AI můžete připravovat články a upravovat stránky. Zveřejnění potvrdíte vy. Návod najdete v administraci v menu MCP server."
              : en ? "Connect Mobilut to your AI assistant via MCP. Your assistant can work directly with your website content, draft articles and request page changes. AI prepares drafts. You confirm publication or deployment. Find the guide under MCP server in the admin." : "Propojte Mobilut s vaším AI asistentem přes MCP. Váš AI asistent pak může pracovat přímo s obsahem webu, připravovat články a zadávat úpravy stránek. Koncepty připraví AI. Zveřejnění článku nebo nasazení úpravy potvrdíte vy. Návod najdete v administraci v menu MCP server."}</Text>
          </Section>
          {role === "manager" && <>
          <Heading as="h2" style={{ fontSize: "20px", lineHeight: "28px", margin: "28px 0 12px" }}>{en ? "What’s in the admin" : "Co najdete v administraci"}</Heading>
          <Text style={paragraph}>
            {en ? "Articles, drafts, images and website settings. Use the “Message the bot” button in the bottom right to request changes or ask for help. You’ll find the admin at " : "Články, koncepty, obrázky a nastavení webu. Přes tlačítko „Napsat botovi“ vpravo dole můžete zadávat úpravy nebo požádat o pomoc. Administraci najdete na "}
            <Link href={baseUrl} style={linkStyle}><strong>{host}</strong></Link>.
          </Text>
          </>}
          </>}
          <Text style={{ ...paragraph, marginTop: "28px" }}><strong>{en ? "The Mobilut team" : "Tým Mobilut"}</strong></Text>
        </Container>
      </Body>
    </Html>
  );
};
