import * as React from "react";
import { Body, Button, Container, Head, Heading, Html, Link, Preview, Section, Text } from "@react-email/components";
import { getBaseUrl } from "@/lib/base-url";
import type { InvitationLocale } from "@/lib/invitation-email";

const paragraph: React.CSSProperties = { fontSize: "16px", lineHeight: "25px", margin: "16px 0" };
const linkStyle: React.CSSProperties = { color: "#5b21b6", textDecoration: "underline" };

export const InviteEmailTemplate = ({ repoName, inviteUrl, locale = "cs", language = locale, accessGranted = false }: {
  email: string;
  repoName: string;
  inviteUrl: string;
  invitedByName?: string;
  invitedByUrl?: string;
  locale?: InvitationLocale;
  language?: InvitationLocale;
  accessGranted?: boolean;
}) => {
  const en = language === "en";
  const baseUrl = getBaseUrl();
  const host = new URL(baseUrl).host;
  return (
    <Html lang={language}>
      <Head />
      <Preview>{en ? "Open the admin to manage your website." : "Otevřete administraci a spravujte svůj web."}</Preview>
      <Body style={{ backgroundColor: "#f5f3ff", color: "#18181b", fontFamily: "Arial, sans-serif", margin: "0", padding: "16px 8px" }}>
        <Container style={{ backgroundColor: "#ffffff", width: "100%", maxWidth: "560px", margin: "0 auto", padding: "28px 20px", borderRadius: "16px" }}>
          <Heading style={{ fontSize: "26px", lineHeight: "32px", margin: "0 0 24px" }}>Mobilut</Heading>
          <Text style={paragraph}>{en ? "Hello," : "Dobrý den,"}</Text>
          <Text style={paragraph}>
            {en ? <>You now have access to manage <strong>{repoName}</strong> in Mobilut.</> : <>Právě jsme vám zpřístupnili správu webu <strong>{repoName}</strong> v nástroji Mobilut.</>}
          </Text>
          <Text style={paragraph}><strong>{en ? "Mobilut = a secure website you can manage from your phone." : "Mobilut = bezpečný web, který můžete spravovat z mobilu."}</strong></Text>
          <Section style={{ margin: "24px 0" }}>
            <Button href={inviteUrl} style={{ backgroundColor: "#009869", color: "#ffffff", fontSize: "16px", fontWeight: 700, lineHeight: "24px", padding: "14px 20px", borderRadius: "8px", textAlign: "center" }}>
              {en ? (accessGranted ? "Open the admin" : "Accept invitation and open the admin") : (accessGranted ? "Otevřít administraci" : "Přijmout pozvánku a otevřít administraci")}
            </Button>
          </Section>
          <Text style={paragraph}>{en ? "Sign in with the same email address that received this invitation and enter the verification code sent to your inbox." : "Přihlaste se stejným e-mailem, na který přišla pozvánka, a zadejte ověřovací kód z e-mailu."}</Text>
          <Heading as="h2" style={{ fontSize: "20px", lineHeight: "28px", margin: "28px 0 12px" }}>{en ? "What’s in the admin" : "Co najdete v administraci"}</Heading>
          <Text style={paragraph}>
            {en ? "Articles, drafts, images and website settings. Use the “Message the bot” button in the bottom right to request changes or ask for help. You’ll find the admin at " : "Články, koncepty, obrázky a nastavení webu. Přes tlačítko „Napsat botovi“ vpravo dole můžete zadávat úpravy nebo požádat o pomoc. Administraci najdete na "}
            <Link href={baseUrl} style={linkStyle}><strong>{host}</strong></Link>.
          </Text>
          <Text style={paragraph}>{en ? "The MCP connection guide is in your website overview." : "Návod k propojení s AI přes MCP najdete v přehledu webu."}</Text>
          <Text style={{ ...paragraph, marginTop: "28px" }}><strong>{en ? "The Mobilut team" : "Tým Mobilut"}</strong></Text>
        </Container>
      </Body>
    </Html>
  );
};
