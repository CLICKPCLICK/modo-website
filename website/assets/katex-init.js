// Render the formulas on the metric and protocol pages (pymdownx.arithmatex, generic mode).
document$.subscribe(() => {
  document.querySelectorAll(".arithmatex").forEach((el) => {
    if (window.renderMathInElement) {
      renderMathInElement(el, {
        delimiters: [
          { left: "\\[", right: "\\]", display: true },
          { left: "\\(", right: "\\)", display: false },
        ],
        throwOnError: false,
      });
    }
  });
});
