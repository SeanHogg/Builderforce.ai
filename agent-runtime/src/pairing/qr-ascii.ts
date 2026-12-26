import qrcode from "qrcode-terminal";

/** Renders `data` as a compact terminal QR code. */
export function renderQrAscii(data: string): Promise<string> {
  return new Promise((resolve) => {
    qrcode.generate(data, { small: true }, (output: string) => {
      resolve(output);
    });
  });
}
