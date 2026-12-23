// Normaliza únicamente los metadatos variables que MAST incluye en la salida
// (Generation_Profile, Generation_Date y Generation_Tool). El resto de la
// salida debe coincidir byte a byte (salvo fin de línea y espacios finales).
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
