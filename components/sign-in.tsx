"use client";

import { useUi } from "@/components/use-ui";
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

const brandName = "mobilut";

export function SignIn({ termsUrls }: { termsUrls: Record<"cs" | "en", string | null> }) {
  const ui = useUi();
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
  const legalLinks = (
    <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
      {termsUrl && (
        <a
          className="underline"
          href={termsUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("Podmínky služby", "Terms of service")}
        </a>
      )}
      <a
        className="underline"
        href={t(
          "https://mobilut.com/ochrana-osobnich-udaju/",
          "https://mobilut.com/en/privacy-policy/",
        )}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t("Ochrana osobních údajů", "Privacy policy")}
      </a>
    </div>
  );

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-20 sm:px-6">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <LanguageSwitcher />
      </div>
      <div className="sm:max-w-[340px] w-full">
        <div className="mb-6 flex justify-center">
          <span className="inline-flex items-center gap-2 text-[1.45rem] font-extrabold tracking-[-0.03em]">
            <svg width="22" height="30" viewBox="0 0 22 30" aria-hidden="true">
              <rect x="1.5" y="1.5" width="19" height="27" rx="5" className="fill-[#121311] dark:fill-[#c8f169]" />
              <rect x="8" y="4.5" width="6" height="1.6" rx="0.8" className="fill-white dark:fill-[#121311]" />
              <path
                d="M6.5 15.5l3 3 6-6.5"
                fill="none"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="stroke-[#c8f169] dark:stroke-[#121311]"
              />
            </svg>
            <span>{brandName}</span>
          </span>
        </div>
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
            {legalLinks}
          </div>
        ) : (
          <div className="space-y-6">
            <h1 className="text-lg font-medium tracking-tight text-center">
              {t("Přihlášení do administrace", "Sign in to the dashboard")}
            </h1>
            <form
              className="space-y-2"
              onSubmit={async (event) => {
                event.preventDefault();
                await handleEmailSignIn();
              }}
            >
              <Input
                type="email"
                name="email"
                placeholder={ui("Email")}
                required
                disabled={isSubmitting}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {t("Pokračovat e-mailem", "Continue with email")}
                {submittingMethod === "email" && (
                  <Loader className="size-4 animate-spin" />
                )}
              </Button>
            </form>
            {legalLinks}
          </div>
        )}
      </div>
    </div>
  );
}
