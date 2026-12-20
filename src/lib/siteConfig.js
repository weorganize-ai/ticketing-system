export const siteConfig = {
  operatorName: import.meta.env.VITE_OPERATOR_NAME?.trim() || "Ticketing Experiences (Demo)",
  country: import.meta.env.VITE_OPERATOR_COUNTRY?.trim() || "India",
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL?.trim() || "support@ticketing.example.com",
  supportPhone: import.meta.env.VITE_SUPPORT_PHONE?.trim() || "+91 00000 00000",
  supportAddress: import.meta.env.VITE_SUPPORT_ADDRESS?.trim() || "100 Example Avenue, Bengaluru, Karnataka, India",
  demoDetails: !import.meta.env.VITE_SUPPORT_EMAIL?.trim() || !import.meta.env.VITE_OPERATOR_NAME?.trim(),
};
