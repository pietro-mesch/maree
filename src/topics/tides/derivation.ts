// Formula steps. \tm{id}{...} marks a term that should travel to the term with the same id
// in the next formula; everything else cross-fades.
export const derivation = [
  String.raw`\tm{an}{a_{\text{near}}} = \tm{f1}{\frac{GM}{(d-R)^2}}`,
  String.raw`\tm{an}{a_{\text{near}}} - \tm{ac}{a_{\text{centre}}} = \tm{f1}{\frac{GM}{(d-R)^2}} - \tm{pre}{\frac{GM}{d^2}}`,
  String.raw`\tm{an}{a_{\text{near}}} - \tm{ac}{a_{\text{centre}}} = \tm{pre}{\frac{GM}{d^2}} \Big[ \tm{br}{\left(1-\frac{R}{d}\right)^{-2}} - \tm{one}{1} \Big]`,
  String.raw`\tm{an}{a_{\text{near}}} - \tm{ac}{a_{\text{centre}}} \approx \tm{pre}{\frac{GM}{d^2}} \Big[ \tm{br}{1+\frac{2R}{d}} - \tm{one}{1} \Big]`,
  String.raw`\tm{tid}{a_{\text{tidal}}} \approx \tm{res}{\frac{2\,GM R}{d^3}}`,
  String.raw`\tm{h}{h(\theta)} = \tm{amp}{\frac{M}{M_E}\,\frac{R^4}{d^3}} \; \tm{p2}{\frac{3\cos^2\theta - 1}{2}}`,
  String.raw`\tm{amp}{\frac{M}{M_E}\,\frac{R^4}{d^3}} \approx \begin{cases} 36\ \text{cm} & \text{Moon} \\ 16\ \text{cm} & \text{Sun} \end{cases}`,
]
