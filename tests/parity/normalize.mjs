// Normalizes only the variable metadata that MAST includes in its output
// (Generation_Profile, Generation_Date, and Generation_Tool). The rest of the
// output must match byte for byte (except line endings and trailing spaces).
export function normalizeMastOutput(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/^(\s*Generation_(?:Profile|Date|Tool)\s*=>)[^\n]*$/gm, (line, prefix) => {
      const trimmed = line.trimEnd();
      const suffix = trimmed.endsWith(');') ? ');' : trimmed.endsWith(',') ? ',' : '';
      return `${prefix} <meta>${suffix}`;
    })
    .replace(/[ \t]+$/gm, '')
    .trimEnd() + '\n';
}
