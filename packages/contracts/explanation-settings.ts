import { z } from "zod";

export const explanationSettings = z.strictObject({
  detail: z.enum(["simple", "detailed"]),
  terminology: z.enum(["plain", "technical"]),
  language: z.enum(["en", "es"]),
});

export type ExplanationSettings = z.infer<typeof explanationSettings>;

export const defaultExplanationSettings: ExplanationSettings = {
  detail: "detailed",
  terminology: "plain",
  language: "en",
};

const reviewedSpanishLabels: Record<string, string> = {
  "Explanation settings": "Preferencias de explicación",
  "Ask about this housing decision": "Pregunta sobre esta decisión de vivienda",
  "Review and edit your housing profile": "Revisar y editar tu perfil de vivienda",
  "Detail": "Nivel de detalle",
  "Simple": "Sencilla",
  "Detailed": "Detallada",
  "Terminology": "Terminología",
  "Plain language": "Lenguaje sencillo",
  "Technical terms": "Términos técnicos",
  "Language": "Idioma",
  "English": "Inglés",
  "Spanish": "Español",
  "Show full details": "Mostrar todos los detalles",
  "Hide full details": "Ocultar detalles",
  "Evidence references": "Referencias de evidencia",
  "Reviewed guidance sources": "Fuentes de orientación revisadas",
  "Eligible community observations": "Observaciones comunitarias aptas",
  "Calculation records": "Registros de cálculo",
  "Uncertainty": "Incertidumbre",
  "Questions to check": "Preguntas que conviene comprobar",
  "Summary": "Resumen",
  "Housing information": "Información sobre vivienda",
  "Housing costs and your budget": "Costes de vivienda y tu presupuesto",
  "Viewing checks": "Comprobaciones para la visita",
  "Rent comparison": "Comparación de alquileres",
  "There is not enough information to answer this question.":
    "No hay suficiente información para responder a esta pregunta.",
  "Some records disagree or are disputed. No disputed value has been chosen.":
    "Algunos registros discrepan o están cuestionados. No se ha elegido ningún valor cuestionado.",
  "Some claims have not been independently verified.":
    "Algunas afirmaciones no se han verificado de forma independiente.",
  "Some records have no confirmed update date.":
    "Algunos registros no tienen una fecha de actualización confirmada.",
  "Only part of the available information was reviewed.":
    "Solo se revisó una parte de la información disponible.",
  "Advertised terms need confirmation.":
    "Es necesario confirmar las condiciones anunciadas.",
  "Saved comparison details have not been verified.":
    "Los datos guardados de la comparación no se han verificado.",
  "Rent excludes any extra costs. It does not establish affordability.":
    "El alquiler no incluye posibles costes adicionales y no determina si la vivienda es asequible.",
  "Conflicting reports can refer to different dates or units. Check before relying on them.":
    "Los informes discrepantes pueden referirse a fechas o unidades distintas. Compruébalo antes de confiar en ellos.",
  "A lower rent can still cost you more if you pay bills separately.":
    "Un alquiler más bajo puede acabar costándote más si pagas las facturas por separado.",
  "A shorter contract may leave part of your stay uncovered.":
    "Un contrato más corto puede dejar parte de tu estancia sin cubrir.",
  "A deposit affects the cash you need to move in.":
    "La fianza afecta al dinero que necesitas para mudarte.",
  "Travel time alone cannot tell you the cost of your commute.":
    "El tiempo de viaje por sí solo no indica cuánto cuesta el desplazamiento.",
  "Your usage can change what you pay.":
    "Tu consumo puede cambiar lo que pagas.",
  "General guidance cannot establish your eligibility.":
    "La orientación general no puede determinar si cumples los requisitos.",
  "Check the details that matter to you before committing.":
    "Comprueba los detalles importantes para ti antes de comprometerte.",
  "Which dated record applies to this exact home?":
    "¿Qué registro fechado corresponde exactamente a esta vivienda?",
  "Does each price cover the same number of people and services?":
    "¿Cada precio cubre el mismo número de personas y servicios?",
  "Which dates does the rent cover?":
    "¿Qué fechas cubre el alquiler?",
  "When is the deposit due and how is it returned?":
    "¿Cuándo se paga la fianza y cómo se devuelve?",
  "What would my usual return trip cost?":
    "¿Cuánto costaría mi trayecto habitual de ida y vuelta?",
  "Which bills have usage limits or extra charges?":
    "¿Qué facturas tienen límites de consumo o cargos adicionales?",
  "Which rules apply to my household and this address?":
    "¿Qué normas se aplican a mi hogar y a esta dirección?",
  "Can you confirm the current details in writing?":
    "¿Puedes confirmar por escrito los datos actuales?",
  "Settings are saved in this browser. Generated answers, evidence and quotations remain in their original language.":
    "Las preferencias se guardan en este navegador. Las respuestas generadas, la evidencia y las citas se mantienen en su idioma original.",
};

const plainTerms: Array<[RegExp, string]> = [
  [/\bcanonical property\b/gi, "canonical property (the record connecting related listings)"],
  [/\bevidence coverage\b/gi, "evidence coverage (how much information is available)"],
  [/\bfreshness\b/gi, "freshness (how recently it was checked)"],
  [/\bweighted preferences\b/gi, "weighted preferences (your chosen priorities)"],
  [/\bnormalisation\b/gi, "normalisation (putting values on the same basis)"],
];

export function presentExplanationText(text: string, settings: ExplanationSettings): string {
  const parsed = explanationSettings.parse(settings);
  let result = parsed.language === "es" ? reviewedSpanishLabels[text] ?? text : text;
  if (parsed.terminology === "plain") {
    for (const [pattern, replacement] of plainTerms) {
      result = result.replace(pattern, replacement);
    }
  }
  return result;
}
