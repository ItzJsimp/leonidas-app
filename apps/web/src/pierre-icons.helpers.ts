const DOCUMENT_EXTENSION_COLORS: Readonly<Record<string, string>> = {
  pdf: "light-dark(#d52c36, #ff6762)",
  doc: "light-dark(#1a85d4, #69b1ff)",
  docx: "light-dark(#1a85d4, #69b1ff)",
  odt: "light-dark(#1a85d4, #69b1ff)",
  rtf: "light-dark(#1a85d4, #69b1ff)",
  xls: "light-dark(#199f43, #5ecc71)",
  xlsx: "light-dark(#199f43, #5ecc71)",
  ods: "light-dark(#199f43, #5ecc71)",
  csv: "light-dark(#199f43, #5ecc71)",
  tsv: "light-dark(#199f43, #5ecc71)",
  ppt: "light-dark(#d47628, #ffa359)",
  pptx: "light-dark(#d47628, #ffa359)",
  odp: "light-dark(#d47628, #ffa359)",
  epub: "light-dark(#693acf, #9d6afb)",
};

const LANGUAGE_EXTENSION_ALIASES: Record<string, string> = {
  bash: "sh",
  csharp: "cs",
  elixir: "ex",
  haskell: "hs",
  javascript: "js",
  jsx: "jsx",
  kotlin: "kt",
  markdown: "md",
  mdx: "mdx",
  plaintext: "txt",
  powershell: "ps1",
  python: "py",
  ruby: "rb",
  rust: "rs",
  shell: "sh",
  shellscript: "sh",
  swift: "swift",
  typescript: "ts",
  tsx: "tsx",
  yaml: "yml",
};

const LANGUAGE_FILE_NAMES: Record<string, string> = {
  dockerfile: "Dockerfile",
};

export function basenameOfPath(pathValue: string): string {
  const slashIndex = pathValue.lastIndexOf("/");
  return slashIndex === -1 ? pathValue : pathValue.slice(slashIndex + 1);
}

export function syntheticFileNameForLanguageId(languageId: string): string {
  const normalized = languageId.toLowerCase();
  return (
    LANGUAGE_FILE_NAMES[normalized] ??
    `file.${LANGUAGE_EXTENSION_ALIASES[normalized] ?? normalized}`
  );
}

export function documentIconColorForFileName(fileName: string): string | undefined {
  const base = basenameOfPath(fileName);
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return undefined;
  return DOCUMENT_EXTENSION_COLORS[base.slice(dot + 1).toLowerCase()];
}
