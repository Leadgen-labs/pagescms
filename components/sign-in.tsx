"use client";

import { LanguageSwitcher } from "@/components/webs/language-switcher";
import { useLanguage } from "@/contexts/language-context";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { emailOtp, signIn } from "@/lib/auth-client";
import { getSafeRedirect } from "@/lib/auth-redirect";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { OtpVerificationForm } from "@/components/otp-verification-form";
import { toast } from "@/components/localized-toast";
import { Loader } from "lucide-react";
import { CmsMark } from "@/components/cms-chrome";

const brandName = "mobilut";

export function SignIn({ termsUrls }: { termsUrls: Record<"cs" | "en", string | null> }) {
  const { language, t } = useLanguage();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "otp">("email");
  const [submittingMethod, setSubmittingMethod] = useState<
    "email" | "otp" | null
  >(null);
  const isSubmitting = submittingMethod !== null;

  const searchParams = useSearchParams();
  const error = searchParams.get("error") || "";
  const redirectParam = searchParams.get("redirect") || "";
  const safeRedirect = getSafeRedirect(redirectParam);
  useEffect(() => {
    if (error) toast.error(error, { duration: 12000 });
  }, [error]);

  useEffect(() => {
    const email = searchParams.get("email");
    if (email) setEmail(email.trim().toLowerCase());
  }, [searchParams]);

  const handleEmailSignIn = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      toast.error(t("Neplatný e-mail", "Invalid email"));
      return;
    }

    setSubmittingMethod("email");
    try {
      const result = await emailOtp.sendVerificationOtp({
        email: normalizedEmail,
        type: "sign-in",
      });

      if (result.error?.message) {
        toast.error(result.error.message);
        return;
      }

      setEmail(normalizedEmail);
      setOtp("");
      setStep("otp");
      toast.success(t("Přihlašovací kód jsme odeslali e-mailem.", "We sent you a sign-in code."), { duration: 8000 });
    } finally {
      setSubmittingMethod(null);
    }
  };

  const handleOtpSignIn = async () => {
    if (otp.length !== 6) {
      toast.error(t("Zadejte šestimístný kód.", "Enter the 6-digit code."));
      return;
    }

    setSubmittingMethod("otp");
    try {
      const result = await signIn.emailOtp({
        email,
        otp,
      });

      if (result.error?.message) {
        toast.error(result.error.message);
        return;
      }

      window.location.assign(safeRedirect);
    } finally {
      setSubmittingMethod(null);
    }
  };

  const resetToFullSignIn = () => {
    setStep("email");
    setOtp("");
  };

  const termsUrl = termsUrls[language];
  const termsLink = termsUrl && (
    <p className="text-sm text-muted-foreground">
      <a
        className="underline"
        href={termsUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t("Podmínky služby", "Terms of service")}
      </a>
    </p>
  );

  return (
    <main className="cms-login relative flex justify-center px-4 pb-14 pt-20 sm:px-6 sm:pt-11" data-cms-login>
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <LanguageSwitcher />
      </div>
      <div className="cms-login-inner">
        <div className="cms-login-brand"><CmsMark /><span>{brandName}</span></div>
        <div className="cms-well">
        <div className="cms-panel">
        {step === "otp" ? (
          <div className="space-y-6">
            <OtpVerificationForm
              busy={isSubmitting}
              emailLabel={email}
              otp={otp}
              pending={submittingMethod === "otp"}
              resendDisabled={submittingMethod === "otp"}
              resendPending={submittingMethod === "email"}
              onChange={setOtp}
              onResend={() => void handleEmailSignIn()}
              onSignInAnotherWay={resetToFullSignIn}
              onSubmit={async (event) => {
                event.preventDefault();
                await handleOtpSignIn();
              }}
            />
            {termsLink}
          </div>
        ) : (
          <div className="space-y-6">
            <header className="text-center">
              <h1>{t("Přihlášení", "Sign in")}</h1>
              <p className="mt-1 text-[13px] text-muted-foreground">{t("Přihlaste se do administrace svého webu.", "Sign in to manage your website.")}</p>
            </header>
            <form
              className="space-y-4"
              onSubmit={async (event) => {
                event.preventDefault();
                await handleEmailSignIn();
              }}
            >
              <label className="grid gap-1.5 text-[13px] font-semibold">
                {t("E-mail", "Email")}
              <Input
                type="email"
                name="email"
                placeholder="jana@example.com"
                autoComplete="email"
                className="h-10 font-normal"
                required
                disabled={isSubmitting}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              </label>
              <Button type="submit" className="h-10 w-full" disabled={isSubmitting}>
                {t("Pokračovat e-mailem", "Continue with email")}
                {submittingMethod === "email" && (
                  <Loader className="size-4 animate-spin" />
                )}
              </Button>
            </form>
            {termsLink}
          </div>
        )}
        </div>
        </div>
      </div>
    </main>
  );
}
