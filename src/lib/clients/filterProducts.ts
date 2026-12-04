export interface FilterProduct {
  id: string;
  name: string;
  is_active: boolean;
}

/**
 * Products offered in the client list's product filter: every active product
 * plus deactivated ones that some client still holds as an active product.
 */
export function clientFilterProducts<T extends FilterProduct>(
  products: T[],
  inactiveInUseIds: Iterable<string>,
): T[] {
  const inUse = new Set(inactiveInUseIds);
  return products
    .filter((p) => p.is_active || inUse.has(p.id))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
