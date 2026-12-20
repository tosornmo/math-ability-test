import type { QuestionChartData } from "./question-chart.ts";

export type QuestionCandidate = {
  category_name: string;
  subcategory_name: string | null;
  type: string;
  provisional_level: number | null;
};

export type LevelPerformance = {
  category_name: string;
  level: number;
  attempted: number;
  correct: number;
};

export type QuestionIdentity = {
  id: string;
  prompt: string;
  type: string;
  chart?: QuestionChartData | null;
  options?: { label: string; chart?: QuestionChartData }[] | null;
};

function normalizeText(text: string) {
  return text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("nb-NO");
}

export function questionFingerprint(question: QuestionIdentity) {
  const charts = [
    question.chart ?? null,
    ...(question.options ?? []).filter((option) => option.chart).map((option) => option.chart),
  ];
  const chartIdentity = charts.some(Boolean) ? charts : [];
  if (question.type === "order") {
    if (!question.options || question.options.length < 2) {
      throw new Error(`Sorting question ${question.id} is missing options.`);
    }
    return JSON.stringify([normalizeText(question.prompt), question.options.map((option) => normalizeText(option.label)).sort(), ...chartIdentity]);
  }
  return JSON.stringify([normalizeText(question.prompt), null, ...chartIdentity]);
}

function targets<K>(
  items: readonly QuestionCandidate[], count: number, key: (item: QuestionCandidate) => K,
  weight: (key: K) => number = () => 1,
) {
  const capacity = new Map<K, number>();
  const result = new Map<K, number>();
  for (const item of items) {
    const value = key(item);
    capacity.set(value, (capacity.get(value) ?? 0) + 1);
    if (!result.has(value)) result.set(value, 0);
  }
  for (let i = 0; i < count; i++) {
    let best: K | undefined;
    let minimum = Infinity;
    for (const [value, assigned] of result) {
      const priority = (assigned + 1) / weight(value);
      if (priority < minimum && assigned < capacity.get(value)!) {
        best = value;
        minimum = priority;
      }
    }
    if (best === undefined) throw new Error("Cannot allocate question selection targets.");
    result.set(best, result.get(best)! + 1);
  }
  return result;
}

function adaptiveLevelTargets(
  items: readonly QuestionCandidate[],
  categoryTargets: ReadonlyMap<string, number>,
  performance: readonly LevelPerformance[],
) {
  const performanceByLevel = new Map(
    performance.map((item) => [JSON.stringify([item.category_name, item.level]), item]),
  );
  const result = new Map<string, number>();
  const categories = new Set(items.map((item) => item.category_name));

  for (const category of categories) {
    const categoryItems = items.filter((item) => item.category_name === category);
    const levels = [...new Set(categoryItems.map((item) => item.provisional_level)
      .filter((level): level is number => level !== null))].sort((a, b) => a - b);
    if (!levels.length) {
      for (const [level, count] of targets(categoryItems, categoryTargets.get(category)!, (item) => item.provisional_level)) {
        result.set(JSON.stringify([category, level]), count);
      }
      continue;
    }

    let masteredThrough = -1;
    for (let index = 0; index < levels.length; index++) {
      const observed = performanceByLevel.get(JSON.stringify([category, levels[index]]));
      if (!observed || observed.attempted < 5 || observed.correct / observed.attempted < 0.8) break;
      masteredThrough = index;
    }

    let focusIndex = Math.max(0, masteredThrough);
    let challengeIndex: number | null = null;
    if (masteredThrough < 0) {
      focusIndex = 0;
    } else if (masteredThrough < levels.length - 1) {
      const nextIndex = masteredThrough + 1;
      const observed = performanceByLevel.get(JSON.stringify([category, levels[nextIndex]]));
      if (observed && observed.attempted >= 5 && observed.correct / observed.attempted < 0.8) {
        challengeIndex = nextIndex;
      } else {
        focusIndex = nextIndex;
      }
    }

    const weights = new Map<number, number>();
    for (let index = 0; index < levels.length; index++) {
      weights.set(levels[index], index === focusIndex ? 1
        : index === challengeIndex ? 0.2
          : masteredThrough >= 0 && index < focusIndex ? 0.05
            : 0.01);
    }
    const quotas = targets(
      categoryItems,
      categoryTargets.get(category)!,
      (item) => item.provisional_level,
      (level) => level === null ? 0.01 : weights.get(level) ?? 0.01,
    );
    for (const [level, count] of quotas) result.set(JSON.stringify([category, level]), count);
  }
  return result;
}

export function balanceQuestions<T extends QuestionCandidate>(
  randomized: readonly T[], requested: number, required: ReadonlySet<T> = new Set(),
  performance?: readonly LevelPerformance[],
): T[] {
  const remaining = [...randomized];
  const count = Math.min(requested, remaining.length);
  if (required.size > count || [...required].some((item) => !remaining.includes(item))) {
    throw new Error("Required questions must be available and fit in the test.");
  }
  let requiredLeft = required.size;
  const categoryTargets = targets(remaining, count, (item) => item.category_name);
  const otherTypes = new Set(remaining.filter((item) => item.type !== "order").map((item) => item.type)).size;
  const typeTargets = targets(remaining, count, (item) => item.type,
    (type) => type === "order" && otherTypes ? otherTypes / 4 : 1);
  const levelTargets = targets(remaining, count, (item) => item.provisional_level);
  const categoryLevelTargets = performance === undefined
    ? null
    : adaptiveLevelTargets(remaining, categoryTargets, performance);
  const categories = new Map<string, number>();
  const types = new Map<string, number>();
  const levels = new Map<number | null, number>();
  const categoryLevels = new Map<string, number>();
  const subcategories = new Map<string, number>();
  const selected: T[] = [];

  while (selected.length < count) {
    let best = 0;
    let bestExcess = Infinity;
    let bestSubcategoryCount = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const item = remaining[i];
      if (requiredLeft && !required.has(item)) continue;
      const categoryLevelKey = JSON.stringify([item.category_name, item.provisional_level]);
      const excess = Math.max(0, (categories.get(item.category_name) ?? 0) + 1 - categoryTargets.get(item.category_name)!) +
        Math.max(0, (types.get(item.type) ?? 0) + 1 - typeTargets.get(item.type)!) +
        (categoryLevelTargets
          ? Math.max(0, (categoryLevels.get(categoryLevelKey) ?? 0) + 1 - categoryLevelTargets.get(categoryLevelKey)!)
          : Math.max(0, (levels.get(item.provisional_level) ?? 0) + 1 - levelTargets.get(item.provisional_level)!));
      const subcategoryKey = JSON.stringify([item.category_name, item.subcategory_name]);
      const subcategoryCount = subcategories.get(subcategoryKey) ?? 0;
      if (excess < bestExcess || (excess === bestExcess && subcategoryCount < bestSubcategoryCount)) {
        best = i;
        bestExcess = excess;
        bestSubcategoryCount = subcategoryCount;
      }
    }
    const [item] = remaining.splice(best, 1);
    if (required.has(item)) requiredLeft--;
    selected.push(item);
    categories.set(item.category_name, (categories.get(item.category_name) ?? 0) + 1);
    types.set(item.type, (types.get(item.type) ?? 0) + 1);
    levels.set(item.provisional_level, (levels.get(item.provisional_level) ?? 0) + 1);
    const categoryLevelKey = JSON.stringify([item.category_name, item.provisional_level]);
    categoryLevels.set(categoryLevelKey, (categoryLevels.get(categoryLevelKey) ?? 0) + 1);
    const subcategoryKey = JSON.stringify([item.category_name, item.subcategory_name]);
    subcategories.set(subcategoryKey, (subcategories.get(subcategoryKey) ?? 0) + 1);
  }

  const matchesTargets = () =>
    [...categoryTargets].every(([key, target]) => (categories.get(key) ?? 0) === target) &&
    [...typeTargets].every(([key, target]) => (types.get(key) ?? 0) === target) &&
    (categoryLevelTargets
      ? [...categoryLevelTargets].every(([key, target]) => (categoryLevels.get(key) ?? 0) === target)
      : [...levelTargets].every(([key, target]) => (levels.get(key) ?? 0) === target));
  const delta = <K>(counts: Map<K, number>, oldKey: K, newKey: K, quotas?: Map<K, number>) =>
    oldKey === newKey ? 0 : 2 * (
      (counts.get(newKey) ?? 0) - (quotas?.get(newKey) ?? 0) -
      ((counts.get(oldKey) ?? 0) - (quotas?.get(oldKey) ?? 0)) + 1
    );
  const move = <K>(counts: Map<K, number>, oldKey: K, newKey: K) => {
    counts.set(oldKey, (counts.get(oldKey) ?? 0) - 1);
    counts.set(newKey, (counts.get(newKey) ?? 0) + 1);
  };
  const representatives = (items: T[], excludeRequired = false) => {
    const groups = new Map<string, number>();
    items.forEach((item, index) => {
      if (excludeRequired && required.has(item)) return;
      const key = JSON.stringify([item.category_name, item.type, item.provisional_level]);
      if (!groups.has(key)) groups.set(key, index);
    });
    return [...groups.values()];
  };

  // Sparse category/type/level combinations can make the first pass miss a better mix.
  while (!matchesTargets()) {
    let bestDelta = 0;
    let selectedIndex = -1;
    let remainingIndex = -1;
    const remainingGroups = representatives(remaining);
    for (const i of representatives(selected, true)) {
      const old = selected[i];
      for (const j of remainingGroups) {
        const next = remaining[j];
        const levelChange = categoryLevelTargets
          ? delta(categoryLevels, JSON.stringify([old.category_name, old.provisional_level]),
            JSON.stringify([next.category_name, next.provisional_level]), categoryLevelTargets)
          : delta(levels, old.provisional_level, next.provisional_level);
        const change = delta(categories, old.category_name, next.category_name) +
          delta(types, old.type, next.type, typeTargets.has("order") ? typeTargets : undefined) +
          levelChange;
        if (change < bestDelta) {
          bestDelta = change;
          selectedIndex = i;
          remainingIndex = j;
        }
      }
    }
    if (selectedIndex < 0) break;
    const old = selected[selectedIndex];
    const next = remaining[remainingIndex];
    move(categories, old.category_name, next.category_name);
    move(types, old.type, next.type);
    move(levels, old.provisional_level, next.provisional_level);
    if (categoryLevelTargets) {
      move(categoryLevels, JSON.stringify([old.category_name, old.provisional_level]),
        JSON.stringify([next.category_name, next.provisional_level]));
    }
    selected[selectedIndex] = next;
    remaining[remainingIndex] = old;
  }
  return selected;
}

export function selectUnseenQuestions<T extends QuestionCandidate & { question: QuestionIdentity }>(
  randomized: readonly T[], requested: number, previous: readonly QuestionIdentity[],
  performance: readonly LevelPerformance[] = [],
): T[] {
  const unique = new Map<string, T>();
  const byId = new Map<string, string>();
  for (const candidate of randomized) {
    const fingerprint = questionFingerprint(candidate.question);
    byId.set(candidate.question.id, fingerprint);
    if (!unique.has(fingerprint)) unique.set(fingerprint, candidate);
  }
  if (!unique.size) return [];
  const seen = new Set<string>();
  for (const question of previous) {
    if (seen.size === unique.size) seen.clear();
    const fingerprint = questionFingerprint(question);
    if (unique.has(fingerprint)) seen.add(fingerprint);
    const currentFingerprint = byId.get(question.id);
    if (currentFingerprint) seen.add(currentFingerprint);
  }
  if (seen.size === unique.size) seen.clear();
  const candidates = [...unique.values()];
  const unseen = candidates.filter((candidate) => !seen.has(questionFingerprint(candidate.question)));
  if (unseen.length >= Math.min(requested, candidates.length)) {
    return balanceQuestions(unseen, requested, new Set(), performance);
  }
  return balanceQuestions(candidates, requested, new Set(unseen), performance);
}
