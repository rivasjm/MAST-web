export function Footer() {
  return (
    <footer className="app-footer">
      <div className="footer-inner">
        <p>
          <strong>MAST-web</strong> · Motor MAST 1.7.0.1 (Universidad de Cantabria)
          compilado a WebAssembly con GNAT-LLVM · Licencia{' '}
          <a
            href="https://github.com/rivasjm/MAST-web/blob/main/LICENSE"
            target="_blank"
            rel="noreferrer"
          >
            GPL-3.0-or-later
          </a>
          .
        </p>
        <p>
          Código fuente, parches y scripts de build en{' '}
          <a
            href="https://github.com/rivasjm/MAST-web"
            target="_blank"
            rel="noreferrer"
          >
            github.com/rivasjm/MAST-web
          </a>{' '}
          · MAST original en{' '}
          <a
            href="https://github.com/istr-uc/MAST"
            target="_blank"
            rel="noreferrer"
          >
            github.com/istr-uc/MAST
          </a>
          . Sin backend ni telemetría: los modelos y resultados se quedan en tu navegador.
        </p>
      </div>
    </footer>
  );
}
