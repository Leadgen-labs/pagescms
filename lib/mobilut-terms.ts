export function mobilutTermsUrl(language: string) {
  return language === "en"
    ? "https://mobilut.com/en/general-terms-of-service/"
    : "https://mobilut.com/obchodni-podminky/";
}

export function mobilutPrivacyUrl(language: string) {
  return language === "en"
    ? "https://mobilut.com/en/privacy-policy/"
    : "https://mobilut.com/ochrana-osobnich-udaju/";
}
