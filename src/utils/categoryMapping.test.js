// src/utils/categoryMapping.test.js
//
// This is the most failure-prone piece of business logic in the app: it
// decides which category a scanned product lands in, and past bugs here
// (categories mixing between Carrefour/ChangoMas, one-off categories being
// spawned per scan) shipped silently because nothing tested it. See
// CLAUDE.md's "Categories" section for the intended behavior these tests
// pin down.

import {
  CATEGORY_BRANDS,
  OTROS_CATEGORY,
  CARREFOUR_CATEGORIES,
  CHANGOMAS_CATEGORIES,
  getCategorySetForBrand,
  mapToCarrefourCategory,
  mapToChangoMasCategory,
  resolveProductCategory,
} from './categoryMapping';

describe('getCategorySetForBrand', () => {
  test('returns Otros + the full Carrefour taxonomy for carrefour', () => {
    const set = getCategorySetForBrand(CATEGORY_BRANDS.CARREFOUR);
    expect(set[0]).toEqual(OTROS_CATEGORY);
    expect(set.slice(1)).toEqual(CARREFOUR_CATEGORIES);
  });

  test('returns Otros + the full ChangoMas taxonomy for changomas', () => {
    const set = getCategorySetForBrand(CATEGORY_BRANDS.CHANGOMAS);
    expect(set[0]).toEqual(OTROS_CATEGORY);
    expect(set.slice(1)).toEqual(CHANGOMAS_CATEGORIES);
  });

  test('returns just Otros for a brand with no curated taxonomy', () => {
    expect(getCategorySetForBrand('dia')).toEqual([OTROS_CATEGORY]);
    expect(getCategorySetForBrand(undefined)).toEqual([OTROS_CATEGORY]);
  });

  test('never mixes Carrefour and ChangoMas titles in the same set', () => {
    const carrefourTitles = getCategorySetForBrand(CATEGORY_BRANDS.CARREFOUR).map((c) => c.title);
    const changomasOnlyTitles = CHANGOMAS_CATEGORIES.map((c) => c.title).filter(
      (title) => !CARREFOUR_CATEGORIES.some((c) => c.title === title)
    );
    changomasOnlyTitles.forEach((title) => {
      expect(carrefourTitles).not.toContain(title);
    });
  });
});

describe('mapToCarrefourCategory', () => {
  test('maps a root segment that already matches a curated title (direct match)', () => {
    expect(mapToCarrefourCategory(['Bebidas/Gaseosas/']).title).toBe('Bebidas');
  });

  test('maps a subcategory via keyword when the root name does not literally match', () => {
    expect(mapToCarrefourCategory(['Comidas Preparadas/Congelados/']).title).toBe('Congelados');
  });

  test('falls back to Otros for an empty or missing category path', () => {
    expect(mapToCarrefourCategory([])).toEqual(OTROS_CATEGORY);
    expect(mapToCarrefourCategory(undefined)).toEqual(OTROS_CATEGORY);
  });

  test('falls back to Otros for a path with no known keyword match', () => {
    expect(mapToCarrefourCategory(['Nada que ver con nada/'])).toEqual(OTROS_CATEGORY);
  });
});

describe('mapToChangoMasCategory', () => {
  test('maps a root segment that already matches a curated title (direct match)', () => {
    expect(mapToChangoMasCategory(['Perfumería/Shampoo/']).title).toBe('Perfumería');
  });

  test('maps a subcategory via keyword to the ChangoMas-specific grouping', () => {
    // ChangoMas groups fresh/frozen dairy together, unlike Carrefour which
    // splits it into separate main categories.
    expect(mapToChangoMasCategory(['Otros/Yogur bebible/']).title).toBe('Frescos y Congelados');
  });

  test('falls back to Otros for an empty category path', () => {
    expect(mapToChangoMasCategory([])).toEqual(OTROS_CATEGORY);
  });
});

describe('resolveProductCategory', () => {
  const currentCategories = [OTROS_CATEGORY, ...CARREFOUR_CATEGORIES, ...CHANGOMAS_CATEGORIES];

  test('unmapped brand always resolves to Otros', () => {
    expect(resolveProductCategory(['Cualquier/Cosa/'], currentCategories, 'dia')).toEqual(OTROS_CATEGORY);
    expect(resolveProductCategory(['Bebidas/Gaseosas/'], currentCategories, undefined)).toEqual(OTROS_CATEGORY);
  });

  // "Bebidas", "Almacén", etc. exist in both taxonomies.
  test.each([
    [CATEGORY_BRANDS.CARREFOUR, CARREFOUR_CATEGORIES],
    [CATEGORY_BRANDS.CHANGOMAS, CHANGOMAS_CATEGORIES],
  ])('titles shared by both brands resolve to the %s one', (brand, set) => {
    ['Almacén', 'Bebidas', 'Limpieza', 'Mascotas', 'Hogar', 'Automotor'].forEach((title) => {
      const result = resolveProductCategory([`/${title}/Algo/`], currentCategories, brand);
      expect(result).toEqual(set.find((c) => c.title === title));
    });
  });

  test('never borrows the other brand\'s category when the live list lacks it', () => {
    const onlyCarrefour = [OTROS_CATEGORY, ...CARREFOUR_CATEGORIES];
    const result = resolveProductCategory(['/Bebidas/Gaseosas/'], onlyCarrefour, CATEGORY_BRANDS.CHANGOMAS);
    expect(result.brand).toBe(CATEGORY_BRANDS.CHANGOMAS);
  });

  test('returns the curated category when the live list has not loaded', () => {
    const result = resolveProductCategory(['Bebidas/Gaseosas/'], [], CATEGORY_BRANDS.CARREFOUR);
    expect(result).toMatchObject({ title: 'Bebidas', brand: CATEGORY_BRANDS.CARREFOUR });
  });
});
