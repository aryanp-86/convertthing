import { ConfigurationFiles, type IConfigurationFile, type IConfigurationFiles } from "@imagemagick/magick-wasm";

const READ_WRITE = [
  "PNG", "PNG8", "PNG24", "PNG32", "PNG48", "PNG64",
  "JPEG", "JPG", "GIF", "GIF87", "WEBP", "BMP", "BMP2", "BMP3", "DIB",
  "TIFF", "TIF", "TIFF64", "ICO", "ICON", "AVIF", "HEIC", "HEIF", "JXL",
  "SVG", "MSVG", "MVG", "SVGZ", "RGBA", "RGB", "XC",
];

const DENIED = [
  "EPHEMERAL", "MSL", "TEXT", "URL", "HTTP", "HTTPS", "FTP", "FILE", "LABEL", "CAPTION", "PANGO",
  "INLINE", "DATA", "VID", "CLIPBOARD", "X", "WINDOW", "SCREENSHOT", "FD", "STEGANO", "PS", "EPS", "XPS", "SHOW", "WIN",
];

const DELEGATES = ["gs", "ps", "eps", "pdf", "xps", "http", "https", "ftp", "curl", "wget", "msl", "url", "txt", "text", "ephemeral", "launch", "browse", "edit", "mpeg", "ffmpeg", "zip", "unzip", "7z", "convert", "magick", "inkscape", "rsvg", "rsvg-convert"];

export const POLICY_XML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE policymap [
<!ELEMENT policymap (policy)*>
<!ATTLIST policymap xmlns CDATA #FIXED "">
<!ELEMENT policy EMPTY>
<!ATTLIST policy xmlns CDATA #FIXED "">
<!ATTLIST policy domain NMTOKEN #REQUIRED>
<!ATTLIST policy name NMTOKEN #IMPLIED>
<!ATTLIST policy pattern CDATA #IMPLIED>
<!ATTLIST policy rights NMTOKEN #IMPLIED>
<!ATTLIST policy stealth NMTOKEN #IMPLIED>
<!ATTLIST policy value CDATA #IMPLIED>
]>
<policymap>
  <policy domain="cache" name="shared-secret" value="passphrase"/>
${DELEGATES.map((d) => `  <policy domain="delegate" rights="none" pattern="${d}" />`).join("\n")}
  <policy domain="coder" rights="none" pattern="*" />
  <policy domain="coder" rights="read|write" pattern="{${READ_WRITE.join(",")}}" />
  <policy domain="coder" rights="write" pattern="PDF" />
${DENIED.map((c) => `  <policy domain="coder" rights="none" pattern="${c}" />`).join("\n")}
  <policy domain="path" rights="none" pattern="@*" />
  <policy domain="path" rights="none" pattern="|*" />
  <policy domain="path" rights="none" pattern="-" />
  <policy domain="resource" name="list-length" value="500" />
</policymap>
`;

export function configurationWithPolicy(): IConfigurationFiles {
  const base = ConfigurationFiles.default;
  const policy: IConfigurationFile = { fileName: base.policy.fileName, data: POLICY_XML };
  return {
    log: base.log,
    policy,
    *all() {
      yield base.log;
      yield policy;
    },
  };
}
