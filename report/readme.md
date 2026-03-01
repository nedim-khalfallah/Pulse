# VetraGuard – LaTeX Project Structure

## How to Compile
Use **XeLaTeX + Biber** (recommended) or **pdfLaTeX + Biber**:

```
pdflatex main
biber main
pdflatex main
pdflatex main
```

Or in Overleaf: set compiler to **pdfLaTeX** and bibliography to **Biber**.

---

## File Structure

```
vetraguard/
├── main.tex                     ← Entry point — only \input calls, nothing else
├── preamble.tex                 ← All packages, settings, custom commands
├── references.bib               ← All citations in BibTeX format
│
├── frontmatter/
│   ├── titlepage.tex
│   ├── approval.tex
│   ├── declaration.tex
│   ├── workterm.tex
│   ├── abstract.tex
│   ├── dedications.tex
│   ├── acknowledgement.tex
│   ├── toc.tex                  ← TOC + List of Figures + List of Tables
│   └── abbreviations.tex
│
├── chapters/
│   ├── 01_introduction.tex
│   ├── 02_background.tex
│   ├── 03_methodology.tex
│   ├── 04_iterations.tex        ← Only \input calls to /iterations/
│   ├── 05_results.tex
│   ├── 06_discussion.tex
│   └── 07_conclusions.tex
│
├── iterations/
│   ├── iter1_prototype.tex
│   ├── iter2_ml.tex
│   └── iter3_deployment.tex
│
└── figures/                     ← All images go here
```

---

## Key Rules to Avoid Bugs

1. **Never define packages or `\begin{document}` in subfiles** — only in `preamble.tex` and `main.tex`.
2. **Images** — always place in `/figures/` and reference by filename only (e.g., `\includegraphics{myimage.png}`). The path is set globally in `preamble.tex`.
3. **To skip a chapter temporarily** — comment out its `\input` line in `main.tex`.
4. **Citations** — use `\cite{key}` in text; add entries to `references.bib`.
5. **New abbreviations** — add rows to `frontmatter/abbreviations.tex`.
6. **Tables** — define inline within the relevant chapter/iteration file.
7. **`\newpage`** — each frontmatter file handles its own `\newpage` at the top.

---

## Adding a New Figure

```latex
\begin{figure}[h!]
  \centering
  \includegraphics[width=0.8\textwidth]{your_image.png}
  \caption{Your caption here}
  \label{fig:your_label}
\end{figure}
```

## Adding a New Table

```latex
\begin{table}[htbp]
  \centering
  \renewcommand{\arraystretch}{1.4}
  \begin{tabular}{|c|p{9cm}|}
    \hline
    \textbf{Col 1} & \textbf{Col 2} \\
    \hline
    content & content \\
    \hline
  \end{tabular}
  \caption{Your caption here}
  \label{tab:your_label}
\end{table}
```
