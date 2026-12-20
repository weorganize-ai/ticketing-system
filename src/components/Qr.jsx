import { QRCodeSVG } from "qrcode.react";

// A QR code rendering a ticket code (or any string).
export default function Qr({ value, size = 220, title }) {
  return (
    <QRCodeSVG
      value={value}
      size={size}
      level="M"
      marginSize={4}
      title={title}
      bgColor="#ffffff"
      fgColor="#1b1a16"
      style={{ width: "100%", height: "auto" }}
    />
  );
}
