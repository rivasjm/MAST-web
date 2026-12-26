export function Footer({ onClose }: { onClose?: () => void }) {
  return (
    <footer id="app-attribution" className="app-footer" data-testid="app-footer">
      <div className="footer-inner">
        <p>
          <strong>MAST-web</strong> · MAST engine 1.7.0.1 (Universidad de Cantabria)
          compiled to WebAssembly with GNAT-LLVM · License{' '}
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
          Source code, patches, and build scripts at{' '}
          <a
            href="https://github.com/rivasjm/MAST-web"
            target="_blank"
            rel="noreferrer"
          >
            github.com/rivasjm/MAST-web
          </a>{' '}
          · Original MAST at{' '}
          <a
            href="https://github.com/istr-uc/MAST"
            target="_blank"
            rel="noreferrer"
          >
            github.com/istr-uc/MAST
          </a>
          . No backend or telemetry: models and results stay in your browser.
        </p>
        {onClose && (
          <button
            type="button"
            className="footer-close"
            onClick={onClose}
            aria-label="Hide attribution and license"
            data-testid="footer-close"
          >
            Hide
          </button>
        )}
      </div>
    </footer>
  );
}
