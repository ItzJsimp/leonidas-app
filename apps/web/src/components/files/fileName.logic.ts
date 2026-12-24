/** Why a typed name cannot be used, or null. `allowFolders` accepts `folder/name`. */
export function fileNameProblem(name: string, allowFolders: boolean): string | null {
  const segments = name.split("/");
  if (segments.at(-1) === "") return "Type a file name.";
  if (!allowFolders && segments.length > 1) return "Type a name without a / character.";
  // Windows refuses these, and `name:other` there writes to a hidden stream of `name`.
  // oxlint-disable-next-line no-control-regex -- Control characters are what this rejects.
  if (/[<>:"\\|?*\u0000-\u001f]/.test(name)) {
    return 'A file name cannot contain \\ < > : " | ? or *';
  }
  if (segments.some((segment) => segment === "" || /[. ]$/.test(segment))) {
    return "A file or folder name cannot be empty or end with a dot or a space.";
  }
  return null;
}
