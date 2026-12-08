export const DEFAULT_ORGANIZATION_NAME =
  process.env.NEXT_PUBLIC_ORGANIZATION_NAME ||
  process.env.ORGANIZATION_NAME ||
  "Ayuntamiento de Villarta de San Juan";

export const DEFAULT_ORGANIZATION_CIF =
  process.env.NEXT_PUBLIC_ORGANIZATION_CIF ||
  process.env.ORGANIZATION_CIF ||
  "P1309700A";

export function getDefaultTargetEntityLabel(): string {
  return DEFAULT_ORGANIZATION_CIF
    ? `${DEFAULT_ORGANIZATION_NAME} (${DEFAULT_ORGANIZATION_CIF})`
    : DEFAULT_ORGANIZATION_NAME;
}
