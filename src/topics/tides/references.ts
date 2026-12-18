import { defineReferences } from "../../engine"

/**
 * Sources for the tides topic. Cite one in a card with <Cite r={refs.galileo} />; numbers
 * follow the order below, and the full list is shown at the end of the page.
 */
export const refs = defineReferences({
  plutarch: {
    author: "Pseudo-Plutarco",
    title: "De placitis philosophorum",
    year: "II sec. d.C.",
    source: "Libro III, cap. 17: sul flusso e riflusso del mare",
  },
  galileo: {
    author: "Galileo Galilei",
    title: "Dialogo sopra i due massimi sistemi del mondo",
    year: 1632,
    source: "Giornata quarta",
  },
  shom: {
    author: "REFMAR/Shom",
    title: "Mareografo di Saint-Malo: livello del mare orario validato",
    year: "2025–2026",
    source: "doi:10.17183/REFMAR#RONIM",
    url: "https://data.shom.fr",
  },
})
