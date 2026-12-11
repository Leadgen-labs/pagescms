"use client";

import { UiText } from "@/components/ui-text";
import { useLanguage } from "@/contexts/language-context";
import { useState } from "react";
import { signIn, signOut } from "@/lib/auth-client";
import { getAuthCallbackURL, getSafeRedirect } from "@/lib/auth-redirect";
import { toast } from "@/components/localized-toast";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Loader } from "lucide-react";

const GithubAuthExpired = () => {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      const returnTo = getSafeRedirect(`${window.location.pathname}${window.location.search}`);
      const result = await signIn.social({
        provider: "github",
        callbackURL: getAuthCallbackURL(returnTo),
        errorCallbackURL: `/sign-in?redirect=${encodeURIComponent(returnTo)}`,
        disableRedirect: true,
      });
      if (result.data?.url) {
        window.location.assign(result.data.url);
        return;
      }
      if (result.error?.message) {
        toast.error(result.error.message);
        return;
      }
      toast.error(t("Propojení s GitHubem se nepodařilo obnovit.", "Could not reconnect to GitHub."));
    } catch {
      toast.error(t("Propojení s GitHubem se nepodařilo obnovit.", "Could not reconnect to GitHub."));
    } finally {
      setReconnecting(false);
    }
  };

  const handleSignInAgain = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await signOut();
    } finally {
      const returnTo = getSafeRedirect(`${window.location.pathname}${window.location.search}`);
      const signInUrl =
        returnTo && returnTo !== "/sign-in"
          ? `/sign-in?redirect=${encodeURIComponent(returnTo)}`
          : "/sign-in";
      window.location.assign(signInUrl);
    }
  };

  return (
    <Empty className="absolute inset-0 border-0 rounded-none">
      <EmptyHeader>
        <EmptyTitle><UiText text={"GitHub session expired"} /></EmptyTitle>
        <EmptyDescription><UiText text={"Your GitHub session has expired. You'll need to sign in again."} /></EmptyDescription>
        <Button onClick={handleReconnect} disabled={loading || reconnecting}>
          {t("Obnovit propojení s GitHubem", "Reconnect GitHub")}
          {reconnecting && <Loader className="size-4 animate-spin" />}
        </Button>
        <Button variant="ghost" onClick={handleSignInAgain} disabled={loading || reconnecting}>
          <ArrowLeft className="size-4" />
          <UiText text={"Sign in another way"} /> {loading && <Loader className="size-4 animate-spin" />}
        </Button>
      </EmptyHeader>
    </Empty>
  );
};

export { GithubAuthExpired };
