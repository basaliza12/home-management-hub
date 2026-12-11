import {
  BookOpen,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_HOUSEHOLD_RECIPES,
  isMumMember,
  MEAL_PLAN_CATALOG,
  MEAL_PLAN_CATEGORIES,
  RECIPE_TAGS,
} from '../data/householdCatalog';
import { isSystemAdminMember } from '../utils/auth';
import {
  CoreRecipeTag,
  FamilyMember,
  HouseholdRecipe,
  MealFoodCategory,
  MealPlanEntry,
  MealSlot,
  RecipeTag,
} from '../types/hub';

interface MealPlannerViewProps {
  meals: MealPlanEntry[];
  recipes?: HouseholdRecipe[];
  members: FamilyMember[];
  activeMember?: FamilyMember;
  globalSearch?: string;
  onAddMeal: (input: Omit<MealPlanEntry, 'id'>) => void;
  onUpdateMeal?: (id: string, patch: Partial<Omit<MealPlanEntry, 'id'>>) => void;
  onToggleMealValidated: (id: string) => void;
  onDeleteMeal: (id: string) => void;
  onSendIngredientsToShopping: (ingredients: string[], dishName: string) => void;
  onAddRecipe?: (input: Omit<HouseholdRecipe, 'id'>) => void;
  onToggleRecipeTag?: (recipeId: string, tag: RecipeTag) => void;
  onDeleteRecipe?: (recipeId: string) => void;
}

const SLOTS: MealSlot[] = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

const SLOT_EMOJI: Record<MealSlot, string> = {
  Breakfast: '🍳',
  Lunch: '🥗',
  Dinner: '🍽️',
  Snack: '🍎',
};

const MEAL_CATEGORY_EMOJI: Record<MealFoodCategory, string> = {
  Food: '🍚',
  Sauce: '🥘',
  'Vegetables & Local Greens': '🥬',
  'Beverages & Drinks': '☕',
  Fruits: '🍍',
  Snacks: '🥟',
};

const MEAL_SLOT_TAGS: CoreRecipeTag[] = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
const DIETARY_STYLE_TAGS: CoreRecipeTag[] = ['Healthy', 'Vegan', 'Traditional', 'Quick'];

const CORE_TAG_STYLE: Record<CoreRecipeTag, string> = {
  Breakfast: 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200',
  Lunch: 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200',
  Dinner: 'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-200',
  Snacks: 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200',
  Healthy: 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200',
  Vegan: 'border-lime-200 dark:border-lime-800 bg-lime-50 dark:bg-lime-950/50 text-lime-900 dark:text-lime-200',
  Traditional: 'border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/50 text-orange-900 dark:text-orange-200',
  Quick: 'border-cyan-200 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-900 dark:text-cyan-200',
};

function getRecipeTagStyle(tag: RecipeTag): string {
  if (tag in CORE_TAG_STYLE) {
    return CORE_TAG_STYLE[tag as CoreRecipeTag];
  }
  return 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200';
}

const MEAL_BANNER_IMAGE = '/src/assets/images/family_meal_table_1795763977899.jpg';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getMondayOfWeek(base: Date): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function resolveSlotFromRecipe(recipe: HouseholdRecipe): MealSlot {
  if (recipe.tags.includes('Breakfast')) return 'Breakfast';
  if (recipe.tags.includes('Lunch')) return 'Lunch';
  if (recipe.tags.includes('Snacks') || recipe.type === 'Snack') return 'Snack';
  return 'Dinner';
}

export function MealPlannerView({
  meals,
  recipes = DEFAULT_HOUSEHOLD_RECIPES,
  members,
  activeMember,
  globalSearch = '',
  onAddMeal,
  onUpdateMeal,
  onToggleMealValidated,
  onDeleteMeal,
  onSendIngredientsToShopping,
  onAddRecipe,
  onToggleRecipeTag,
  onDeleteRecipe,
}: MealPlannerViewProps) {
  const cookableMembers = useMemo(() => {
    const filtered = members.filter(
      (m) =>
        !isSystemAdminMember(m) &&
        m.name.trim().toLowerCase() !== 'system administrator'
    );
    return filtered.length > 0 ? filtered : members;
  }, [members]);

  const [weekStart, setWeekStart] = useState<Date>(() => getMondayOfWeek(new Date()));
  const [formDate, setFormDate] = useState(() => toIsoDate(new Date()));
  const [formSlot, setFormSlot] = useState<MealSlot>('Dinner');
  const [formCook, setFormCook] = useState(cookableMembers[0]?.name ?? 'Head of Household');

  useEffect(() => {
    if (cookableMembers.length === 0) return;
    if (!cookableMembers.some((m) => m.name === formCook)) {
      setFormCook(cookableMembers[0].name);
    }
  }, [cookableMembers, formCook]);
  const [selections, setSelections] = useState<Partial<Record<MealFoodCategory, string[]>>>({});
  const [formNotes, setFormNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);

  // Recipe Book & Filtering states
  const [showRecipes, setShowRecipes] = useState(false);
  const [recipeSearch, setRecipeSearch] = useState('');
  const [recipeCategoryFilter, setRecipeCategoryFilter] = useState<MealFoodCategory | 'All'>('All');
  const [selectedTagFilters, setSelectedTagFilters] = useState<RecipeTag[]>([]);
  const [tagMatchMode, setTagMatchMode] = useState<'all' | 'any'>('all');
  const [editingTagsRecipeId, setEditingTagsRecipeId] = useState<string | null>(null);
  const [customCardTagInput, setCustomCardTagInput] = useState('');

  // Add New Recipe form states
  const [showAddRecipeForm, setShowAddRecipeForm] = useState(false);
  const [newRecipeName, setNewRecipeName] = useState('');
  const [newRecipeCategory, setNewRecipeCategory] = useState<MealFoodCategory>('Food');
  const [newRecipeType, setNewRecipeType] = useState<'Dish' | 'Snack' | 'Beverage'>('Dish');
  const [newRecipePrepTime, setNewRecipePrepTime] = useState('30 mins');
  const [newRecipeIngredients, setNewRecipeIngredients] = useState('');
  const [newRecipeInstructions, setNewRecipeInstructions] = useState('');
  const [newRecipeTags, setNewRecipeTags] = useState<RecipeTag[]>(['Dinner']);
  const [customNewTagInput, setCustomNewTagInput] = useState('');

  // Meal edit & delete confirmation states
  const [confirmDeleteMealId, setConfirmDeleteMealId] = useState<string | null>(null);
  const [editingMeal, setEditingMeal] = useState<MealPlanEntry | null>(null);
  const [editMealDate, setEditMealDate] = useState('');
  const [editMealSlot, setEditMealSlot] = useState<MealSlot>('Dinner');
  const [editMealCook, setEditMealCook] = useState('');
  const [editMealDishName, setEditMealDishName] = useState('');
  const [editMealNotes, setEditMealNotes] = useState('');
  const [editMealSelections, setEditMealSelections] = useState<
    Partial<Record<MealFoodCategory, string[]>>
  >({});

  useEffect(() => {
    if (!editingMeal) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingMeal(null);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [editingMeal]);

  const isMum =
    isMumMember(activeMember) ||
    Boolean(activeMember?.rights?.canValidateMeals) ||
    Boolean(activeMember?.isAdmin) ||
    isSystemAdminMember(activeMember);

  const allSelectedItems = useMemo(() => {
    const items: string[] = [];
    for (const cat of MEAL_PLAN_CATEGORIES) {
      const list = selections[cat] ?? [];
      for (const item of list) {
        if (!items.includes(item)) items.push(item);
      }
    }
    return items;
  }, [selections]);

  const composedDishName = useMemo(() => {
    if (allSelectedItems.length === 0) return '';
    if (allSelectedItems.length === 1) return allSelectedItems[0];
    return `${allSelectedItems.slice(0, -1).join(', ')} & ${allSelectedItems[allSelectedItems.length - 1]}`;
  }, [allSelectedItems]);

  const visibleMeals = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    if (!gq) return meals;
    return meals.filter(
      (m) =>
        m.dishName.toLowerCase().includes(gq) ||
        m.cookName.toLowerCase().includes(gq) ||
        m.slot.toLowerCase().includes(gq) ||
        m.ingredients.some((ing) => ing.toLowerCase().includes(gq))
    );
  }, [meals, globalSearch]);

  const { tagCounts, customRecipeTags } = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const coreTag of RECIPE_TAGS) {
      counts[coreTag] = 0;
    }
    const coreSet = new Set<string>(RECIPE_TAGS);
    const customSet = new Set<string>();
    for (const rec of recipes) {
      for (const tag of rec.tags) {
        counts[tag] = (counts[tag] ?? 0) + 1;
        if (!coreSet.has(tag)) {
          customSet.add(tag);
        }
      }
    }
    return {
      tagCounts: counts,
      customRecipeTags: Array.from(customSet).sort((a, b) => a.localeCompare(b)),
    };
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const query = (recipeSearch || globalSearch).trim().toLowerCase();
    return recipes.filter((rec) => {
      if (recipeCategoryFilter !== 'All' && rec.category !== recipeCategoryFilter) {
        return false;
      }
      if (selectedTagFilters.length > 0) {
        const matchesTags =
          tagMatchMode === 'all'
            ? selectedTagFilters.every((t) => rec.tags.includes(t))
            : selectedTagFilters.some((t) => rec.tags.includes(t));
        if (!matchesTags) return false;
      }
      if (!query) return true;
      return (
        rec.name.toLowerCase().includes(query) ||
        rec.category.toLowerCase().includes(query) ||
        rec.type.toLowerCase().includes(query) ||
        rec.tags.some((t) => t.toLowerCase().includes(query)) ||
        rec.ingredients.some((ing) => ing.toLowerCase().includes(query)) ||
        rec.instructions.toLowerCase().includes(query)
      );
    });
  }, [
    recipes,
    recipeSearch,
    globalSearch,
    recipeCategoryFilter,
    selectedTagFilters,
    tagMatchMode,
  ]);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i);
      return {
        dateStr: toIsoDate(d),
        dayLabel: d.toLocaleDateString('en-US', { weekday: 'short' }),
        dateLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      };
    });
  }, [weekStart]);

  const shiftWeek = (deltaDays: number) => {
    setWeekStart(
      (prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + deltaDays)
    );
  };

  const handleSelectCategoryItem = (category: MealFoodCategory, item: string) => {
    if (!item) return;
    setSelections((prev) => {
      const current = prev[category] ?? [];
      if (current.includes(item)) return prev;
      return {
        ...prev,
        [category]: [...current, item],
      };
    });
  };

  const handleRemoveCategoryItem = (category: MealFoodCategory, item: string) => {
    setSelections((prev) => {
      const nextList = (prev[category] ?? []).filter((x) => x !== item);
      if (nextList.length === 0) {
        const copy = { ...prev };
        delete copy[category];
        return copy;
      }
      return {
        ...prev,
        [category]: nextList,
      };
    });
  };

  const handleToggleTagFilter = (tag: RecipeTag) => {
    setSelectedTagFilters((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleToggleNewRecipeTag = (tag: RecipeTag) => {
    setNewRecipeTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleAddCustomNewRecipeTag = () => {
    const trimmed = customNewTagInput.trim();
    if (!trimmed) return;
    if (!newRecipeTags.includes(trimmed)) {
      setNewRecipeTags((prev) => [...prev, trimmed]);
    }
    setCustomNewTagInput('');
  };

  const handleAddCustomCardTag = (recipe: HouseholdRecipe) => {
    const trimmed = customCardTagInput.trim();
    if (!trimmed || !onToggleRecipeTag) return;
    if (!recipe.tags.includes(trimmed)) {
      onToggleRecipeTag(recipe.id, trimmed);
    }
    setCustomCardTagInput('');
  };

  const handleCreateRecipe = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newRecipeName.trim();
    if (!trimmedName) return;
    const parsedIngredients = newRecipeIngredients
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    onAddRecipe?.({
      name: trimmedName,
      category: newRecipeCategory,
      type: newRecipeType,
      tags: newRecipeTags.length > 0 ? newRecipeTags : ['Dinner'],
      prepTime: newRecipePrepTime.trim() || '30 mins',
      ingredients: parsedIngredients.length > 0 ? parsedIngredients : [trimmedName],
      instructions:
        newRecipeInstructions.trim() ||
        `Prepare ${trimmedName} with fresh household ingredients and serve warm.`,
      isCustom: true,
    });

    setNewRecipeName('');
    setNewRecipeIngredients('');
    setNewRecipeInstructions('');
    setNewRecipeTags(['Dinner']);
    setCustomNewTagInput('');
    setShowAddRecipeForm(false);
    setSelectedTagFilters([]);
    setRecipeCategoryFilter('All');
    setRecipeSearch('');
    setFeedback(`📖 Added "${trimmedName}" to the Family Recipe Database.`);
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (allSelectedItems.length === 0) {
      setFeedback('Please select at least one item from the 6 meal plan categories.');
      setTimeout(() => setFeedback(null), 3500);
      return;
    }

    onAddMeal({
      date: formDate,
      slot: formSlot,
      dishName: composedDishName,
      cookName: formCook,
      ingredients: allSelectedItems,
      selections,
      validated: false,
      notes: formNotes.trim() || undefined,
    });
    setSelections({});
    setFormNotes('');
    setFeedback(`🍽️ Planned ${formSlot} (${composedDishName}) for ${formDate}.`);
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleSendIngredients = (meal: MealPlanEntry) => {
    if (meal.ingredients.length === 0) return;
    onSendIngredientsToShopping(meal.ingredients, meal.dishName);
    setFeedback(
      `🛒 Sent ${meal.ingredients.length} item(s) from "${meal.dishName}" to Shopping List.`
    );
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleStartEditMeal = (meal: MealPlanEntry) => {
    setConfirmDeleteMealId(null);
    setEditingMeal(meal);
    setEditMealDate(meal.date);
    setEditMealSlot(meal.slot);
    setEditMealCook(meal.cookName);
    setEditMealDishName(meal.dishName);
    setEditMealNotes(meal.notes ?? '');
    setEditMealSelections(meal.selections ? { ...meal.selections } : {});
  };

  const handleSelectEditCategoryItem = (category: MealFoodCategory, item: string) => {
    if (!item) return;
    setEditMealSelections((prev) => {
      const current = prev[category] ?? [];
      if (current.includes(item)) return prev;
      const nextSelections = { ...prev, [category]: [...current, item] };
      const allItems = MEAL_PLAN_CATEGORIES.flatMap((c) => nextSelections[c] ?? []);
      if (allItems.length === 1) {
        setEditMealDishName(allItems[0]);
      } else if (allItems.length > 1) {
        setEditMealDishName(
          `${allItems.slice(0, -1).join(', ')} & ${allItems[allItems.length - 1]}`
        );
      }
      return nextSelections;
    });
  };

  const handleRemoveEditCategoryItem = (category: MealFoodCategory, item: string) => {
    setEditMealSelections((prev) => {
      const nextList = (prev[category] ?? []).filter((x) => x !== item);
      const copy = { ...prev };
      if (nextList.length === 0) {
        delete copy[category];
      } else {
        copy[category] = nextList;
      }
      const allItems = MEAL_PLAN_CATEGORIES.flatMap((c) => copy[c] ?? []);
      if (allItems.length === 1) {
        setEditMealDishName(allItems[0]);
      } else if (allItems.length > 1) {
        setEditMealDishName(
          `${allItems.slice(0, -1).join(', ')} & ${allItems[allItems.length - 1]}`
        );
      }
      return copy;
    });
  };

  const handleSaveEditMeal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMeal || !onUpdateMeal) return;
    const selectedItems: string[] = [];
    for (const cat of MEAL_PLAN_CATEGORIES) {
      for (const item of editMealSelections[cat] ?? []) {
        if (!selectedItems.includes(item)) selectedItems.push(item);
      }
    }
    const cleanDishName =
      editMealDishName.trim() ||
      (selectedItems.length === 1
        ? selectedItems[0]
        : selectedItems.length > 1
        ? `${selectedItems.slice(0, -1).join(', ')} & ${selectedItems[selectedItems.length - 1]}`
        : editingMeal.dishName);

    onUpdateMeal(editingMeal.id, {
      date: editMealDate || editingMeal.date,
      slot: editMealSlot,
      cookName: editMealCook || editingMeal.cookName,
      dishName: cleanDishName,
      notes: editMealNotes.trim() || undefined,
      selections: Object.keys(editMealSelections).length > 0 ? editMealSelections : undefined,
      ingredients: selectedItems.length > 0 ? selectedItems : editingMeal.ingredients,
    });
    setEditingMeal(null);
    setFeedback(`Updated ${editMealSlot} meal plan (${cleanDishName}).`);
    setTimeout(() => setFeedback(null), 3500);
  };

  const validatedCount = useMemo(() => meals.filter((m) => m.validated).length, [meals]);
  const hasActiveRecipeFilters =
    recipeSearch.trim().length > 0 ||
    recipeCategoryFilter !== 'All' ||
    selectedTagFilters.length > 0;

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-white dark:bg-slate-900">
        <div className="grid grid-cols-1 items-stretch md:grid-cols-12">
          <div className="flex flex-col justify-between gap-4 p-5 md:col-span-7">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white shrink-0">
                <UtensilsCrossed className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  6-Category Ugandan Family Menu · Mum-Only Meal Plan Validation ({validatedCount}/
                  {meals.length} Validated)
                </p>
                <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  🍽️ Household Meal Planner
                </h1>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Build family meals from Food, Sauce, Vegetables &amp; Local Greens, Beverages &amp;
                  Drinks, Fruits, and Snacks. Only Mum&apos;s Account can validate a meal plan.
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRecipes((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 transition-colors"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>
                      {showRecipes
                        ? 'Hide Recipe Book & Snacks Catalog'
                        : `📖 View Recipe Book & Snacks Catalog (${recipes.length})`}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => shiftWeek(-7)}
                  aria-label="Previous week"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setWeekStart(getMondayOfWeek(new Date()))}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  This Week
                </button>
                <button
                  type="button"
                  onClick={() => shiftWeek(7)}
                  aria-label="Next week"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                  isMum
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isMum ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                    <span>✅ Mum&apos;s Validation Active</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                    <span>🔒 Validation: Mum Only</span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="relative min-h-[140px] md:col-span-5 bg-emerald-50 dark:bg-slate-800">
            {!bannerImgFailed ? (
              <img
                src={MEAL_BANNER_IMAGE}
                alt="Freshly prepared home-cooked family meal spread on a wooden table"
                referrerPolicy="no-referrer"
                onError={() => setBannerImgFailed(true)}
                className="h-full w-full object-cover max-h-48 md:max-h-none"
              />
            ) : (
              <div className="flex h-full items-center justify-center bg-gradient-to-br from-emerald-100 to-teal-50 dark:from-emerald-950/50 dark:to-slate-900 p-6">
                <span className="text-3xl" aria-hidden="true">
                  🍽️
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Family Recipe Book & Snacks Catalog Section */}
      {showRecipes && (
        <section
          aria-label="Family Recipes and Snacks Catalog"
          className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 dark:border-emerald-950 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
                📖
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Family Recipe Database &amp; Snacks Catalog ({filteredRecipes.length}/{recipes.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Search recipes by ingredient or category, filter by meal tags, or add and organize family dishes.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {onAddRecipe && (
                <button
                  type="button"
                  onClick={() => setShowAddRecipeForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{showAddRecipeForm ? 'Close Form' : 'Add Recipe'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowRecipes(false)}
                aria-label="Collapse Recipe Database"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Search Bar & Category Filter */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="relative md:col-span-7">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="recipe-search"
                type="text"
                value={recipeSearch}
                onChange={(e) => setRecipeSearch(e.target.value)}
                placeholder="Search recipes by title, category, or ingredient (e.g., Matooke, Tomatoes, Milk)..."
                aria-label="Search recipes by category or ingredient"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-8 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-700 dark:focus:border-emerald-500 focus:outline-none"
              />
              {recipeSearch && (
                <button
                  type="button"
                  onClick={() => setRecipeSearch('')}
                  aria-label="Clear recipe search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="md:col-span-5 flex items-center gap-2">
              <label htmlFor="recipe-category-filter" className="sr-only">
                Filter recipes by food category
              </label>
              <select
                id="recipe-category-filter"
                value={recipeCategoryFilter}
                onChange={(e) =>
                  setRecipeCategoryFilter(e.target.value as MealFoodCategory | 'All')
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-emerald-700 dark:focus:border-emerald-500 focus:outline-none"
              >
                <option value="All">All Food Categories ({recipes.length})</option>
                {MEAL_PLAN_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {MEAL_CATEGORY_EMOJI[cat]} {cat}
                  </option>
                ))}
              </select>

              {hasActiveRecipeFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setRecipeSearch('');
                    setRecipeCategoryFilter('All');
                    setSelectedTagFilters([]);
                  }}
                  className="shrink-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Visual Multi-Tag Filter Component */}
          <div
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-3"
            role="region"
            aria-label="Visual recipe tag filter"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <Tag className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  Filter by Recipe Tags
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedTagFilters.length === 0
                    ? `All ${recipes.length} recipes`
                    : `${filteredRecipes.length} matched · ${selectedTagFilters.length} selected`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedTagFilters.length > 1 && (
                  <div
                    className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5"
                    role="group"
                    aria-label="Tag match mode"
                  >
                    <button
                      type="button"
                      onClick={() => setTagMatchMode('all')}
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        tagMatchMode === 'all'
                          ? 'bg-emerald-700 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Match All
                    </button>
                    <button
                      type="button"
                      onClick={() => setTagMatchMode('any')}
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        tagMatchMode === 'any'
                          ? 'bg-emerald-700 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Match Any
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedTagFilters([])}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    selectedTagFilters.length === 0
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {selectedTagFilters.length === 0 ? `All (${recipes.length})` : 'Clear Tags'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Meal Slots
                </p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Meal slot tags">
                  {MEAL_SLOT_TAGS.map((tag) => {
                    const isActive = selectedTagFilters.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => handleToggleTagFilter(tag)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-emerald-400 dark:hover:border-emerald-600'
                        }`}
                      >
                        <span>{tag}</span>
                        <span
                          className={`font-mono tabular-nums text-[10px] ${
                            isActive ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {tagCounts[tag] ?? 0}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Dietary &amp; Preparation Style
                </p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dietary and style tags">
                  {DIETARY_STYLE_TAGS.map((tag) => {
                    const isActive = selectedTagFilters.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => handleToggleTagFilter(tag)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-emerald-400 dark:hover:border-emerald-600'
                        }`}
                      >
                        <span>{tag}</span>
                        <span
                          className={`font-mono tabular-nums text-[10px] ${
                            isActive ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {tagCounts[tag] ?? 0}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {customRecipeTags.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-200/80 dark:border-slate-700/80 pt-2">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Custom Household Tags
                </p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Custom household tags">
                  {customRecipeTags.map((tag) => {
                    const isActive = selectedTagFilters.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => handleToggleTagFilter(tag)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-emerald-400 dark:hover:border-emerald-600'
                        }`}
                      >
                        <span>{tag}</span>
                        <span
                          className={`font-mono tabular-nums text-[10px] ${
                            isActive ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {tagCounts[tag] ?? 0}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Add New Recipe Form */}
          {showAddRecipeForm && onAddRecipe && (
            <form
              onSubmit={handleCreateRecipe}
              className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-3"
            >
              <h3 className="font-display text-xs font-bold uppercase tracking-wide text-emerald-900 dark:text-emerald-300">
                Add New Recipe to Household Database
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label htmlFor="new-recipe-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Dish or Snack Name *
                  </label>
                  <input
                    id="new-recipe-name"
                    type="text"
                    required
                    value={newRecipeName}
                    onChange={(e) => setNewRecipeName(e.target.value)}
                    placeholder="e.g., Katogo (Matooke & Offals) or Fresh Avocado Salad"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="new-recipe-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Food Category
                  </label>
                  <select
                    id="new-recipe-cat"
                    value={newRecipeCategory}
                    onChange={(e) => setNewRecipeCategory(e.target.value as MealFoodCategory)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
                  >
                    {MEAL_PLAN_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {MEAL_CATEGORY_EMOJI[cat]} {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="new-recipe-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Type
                    </label>
                    <select
                      id="new-recipe-type"
                      value={newRecipeType}
                      onChange={(e) => setNewRecipeType(e.target.value as 'Dish' | 'Snack' | 'Beverage')}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
                    >
                      <option value="Dish">Dish</option>
                      <option value="Snack">Snack</option>
                      <option value="Beverage">Beverage</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="new-recipe-prep" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Prep Time
                    </label>
                    <input
                      id="new-recipe-prep"
                      type="text"
                      value={newRecipePrepTime}
                      onChange={(e) => setNewRecipePrepTime(e.target.value)}
                      placeholder="30 mins"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Recipe Tags (Select multiple or add your own)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(new Set([...RECIPE_TAGS, ...customRecipeTags, ...newRecipeTags])).map(
                    (tag) => {
                      const active = newRecipeTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleToggleNewRecipeTag(tag)}
                          className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'border-emerald-700 bg-emerald-700 text-white'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {tag}
                        </button>
                      );
                    }
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={customNewTagInput}
                    onChange={(e) => setCustomNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomNewRecipeTag();
                      }
                    }}
                    placeholder="Add custom tag (e.g., Sunday Special, High-Protein)..."
                    aria-label="Custom recipe tag"
                    className="w-full max-w-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomNewRecipeTag}
                    className="rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    + Add Tag
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label htmlFor="new-recipe-ingredients" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Ingredients (comma-separated)
                  </label>
                  <input
                    id="new-recipe-ingredients"
                    type="text"
                    value={newRecipeIngredients}
                    onChange={(e) => setNewRecipeIngredients(e.target.value)}
                    placeholder="e.g., Matooke, Tomatoes, Onions, Doodo, Salt"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="new-recipe-instructions" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Preparation Instructions
                  </label>
                  <input
                    id="new-recipe-instructions"
                    type="text"
                    value={newRecipeInstructions}
                    onChange={(e) => setNewRecipeInstructions(e.target.value)}
                    placeholder="Brief preparation steps..."
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddRecipeForm(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Save Recipe
                </button>
              </div>
            </form>
          )}

          {/* Filtered Recipe Grid */}
          {filteredRecipes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No recipes match your current search or filter.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Try another ingredient, select a different tag, or reset filters.
              </p>
              {hasActiveRecipeFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setRecipeSearch('');
                    setRecipeCategoryFilter('All');
                    setSelectedTagFilters([]);
                  }}
                  className="mt-2 inline-flex items-center rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200"
                >
                  Clear Recipe Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredRecipes.map((recipe) => {
                const isEditingTags = editingTagsRecipeId === recipe.id;
                return (
                  <div
                    key={recipe.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-md bg-emerald-100 dark:bg-emerald-950 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                          {MEAL_CATEGORY_EMOJI[recipe.category]} {recipe.type} · {recipe.category}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-mono font-medium text-slate-500">
                            ⏱️ {recipe.prepTime}
                          </span>
                          {recipe.isCustom && onDeleteRecipe && (
                            <button
                              type="button"
                              onClick={() => onDeleteRecipe(recipe.id)}
                              aria-label={`Delete recipe ${recipe.name}`}
                              className="rounded p-0.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>

                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                        {recipe.name}
                      </h3>

                      {/* Tags Display & Inline Editor */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1">
                          {recipe.tags.map((tag) => (
                            <span
                              key={tag}
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getRecipeTagStyle(tag)}`}
                            >
                              {tag}
                            </span>
                          ))}
                          {onToggleRecipeTag && (
                            <button
                              type="button"
                              onClick={() => {
                                setCustomCardTagInput('');
                                setEditingTagsRecipeId(isEditingTags ? null : recipe.id);
                              }}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>{isEditingTags ? 'Done' : 'Edit Tags'}</span>
                            </button>
                          )}
                        </div>

                        {isEditingTags && onToggleRecipeTag && (
                          <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2">
                            <div className="flex flex-wrap gap-1">
                              {Array.from(new Set([...RECIPE_TAGS, ...customRecipeTags, ...recipe.tags])).map(
                                (tag) => {
                                  const active = recipe.tags.includes(tag);
                                  return (
                                    <button
                                      key={tag}
                                      type="button"
                                      onClick={() => onToggleRecipeTag(recipe.id, tag)}
                                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                        active
                                          ? 'border-emerald-700 bg-emerald-700 text-white'
                                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      {active ? '✓ ' : '+ '}
                                      {tag}
                                    </button>
                                  );
                                }
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={customCardTagInput}
                                onChange={(e) => setCustomCardTagInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddCustomCardTag(recipe);
                                  }
                                }}
                                placeholder="Custom tag..."
                                aria-label={`Add custom tag for ${recipe.name}`}
                                className="min-w-0 flex-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[10px] text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleAddCustomCardTag(recipe)}
                                className="shrink-0 rounded border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-1 text-[10px] font-semibold text-emerald-900 dark:text-emerald-200"
                              >
                                + Add
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div>
                        <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Ingredients:
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {recipe.ingredients.map((ing, idx) => (
                            <span
                              key={idx}
                              className="rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                            >
                              {ing}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                          Instructions:
                        </p>
                        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                          {recipe.instructions}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const chosenSlot = resolveSlotFromRecipe(recipe);
                        onAddMeal({
                          date: formDate,
                          slot: chosenSlot,
                          dishName: recipe.name,
                          cookName: formCook,
                          ingredients: recipe.ingredients,
                          validated: false,
                          notes: `Recipe: ${recipe.name} (${recipe.prepTime})`,
                        });
                        setFeedback(`🍽️ Scheduled "${recipe.name}" for ${chosenSlot} on ${formDate}!`);
                        setTimeout(() => setFeedback(null), 3500);
                      }}
                      className="mt-2 w-full rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold py-2 text-xs transition-colors"
                    >
                      Quick Add to Meal Plan ⚡
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Add Meal Form with 6 Standardized Categories */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-600 text-white shrink-0">
              <ChefHat className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                🍲 Plan a Meal from Standardized Categories
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select items from any of the 6 household menu categories below to compose a meal
              </p>
            </div>
          </div>
          {feedback && <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{feedback}</span>}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="meal-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                📅 Date
              </label>
              <input
                id="meal-date"
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="meal-slot" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                🕒 Meal Slot
              </label>
              <select
                id="meal-slot"
                value={formSlot}
                onChange={(e) => setFormSlot(e.target.value as MealSlot)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              >
                {SLOTS.map((s) => (
                  <option key={s} value={s}>
                    {SLOT_EMOJI[s]} {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="meal-cook" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                👩‍🍳 Assigned Cook
              </label>
              <select
                id="meal-cook"
                value={formCook}
                onChange={(e) => setFormCook(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              >
                {cookableMembers.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.accountLabel ? `${m.name} (${m.accountLabel})` : m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="meal-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                📝 Preparation Notes (Optional)
              </label>
              <input
                id="meal-notes"
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="e.g. Low salt, steamed in banana leaves"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>

          {/* 6 Category Selectors */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {MEAL_PLAN_CATEGORIES.map((category) => {
              const selectedForCat = selections[category] ?? [];
              const options = MEAL_PLAN_CATALOG[category];
              return (
                <div
                  key={category}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 p-3 space-y-2"
                >
                  <label
                    htmlFor={`meal-cat-${category}`}
                    className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <span>
                      {MEAL_CATEGORY_EMOJI[category]} {category}
                    </span>
                    <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                      {selectedForCat.length} selected
                    </span>
                  </label>
                  <select
                    id={`meal-cat-${category}`}
                    value=""
                    onChange={(e) => handleSelectCategoryItem(category, e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  >
                    <option value="">+ Select from {category} ({options.length})...</option>
                    {options.map((item) => (
                      <option key={item} value={item}>
                        {selectedForCat.includes(item) ? `✓ ${item}` : item}
                      </option>
                    ))}
                  </select>

                  {selectedForCat.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {selectedForCat.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => handleRemoveCategoryItem(category, item)}
                          title={`Remove ${item}`}
                          className="inline-flex items-center gap-1 rounded-md border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 text-[11px] font-medium text-teal-950 dark:text-teal-200 hover:bg-red-50 dark:hover:bg-red-950/60 hover:border-red-200 dark:hover:border-red-800 hover:text-red-800 dark:hover:text-red-300 transition-colors"
                        >
                          <span>{item}</span>
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Composed Meal Preview</p>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {composedDishName || 'Choose items from any of the 6 categories above...'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {allSelectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelections({})}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  Clear Selection
                </button>
              )}
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save Meal Plan</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Weekly Meal Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-7">
        {weekDays.map((day) => {
          const dayMeals = visibleMeals.filter((m) => m.date === day.dateStr);
          return (
            <section
              key={day.dateStr}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <div>
                  <p className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                    📅 {day.dayLabel}
                  </p>
                  <p className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    {day.dateLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormDate(day.dateStr)}
                  title={`Plan meal for ${day.dateStr}`}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {dayMeals.length === 0 ? (
                <p className="py-4 text-center text-[11px] text-slate-400 dark:text-slate-500">No meals planned</p>
              ) : (
                <div className="space-y-2.5">
                  {dayMeals.map((meal) => (
                    <div
                      key={meal.id}
                      className={`rounded-lg border p-2.5 space-y-2 ${
                        meal.validated
                          ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-teal-900 dark:text-teal-300">
                          {SLOT_EMOJI[meal.slot]} {meal.slot}
                        </span>
                        <div className="flex items-center gap-1">
                          {onUpdateMeal && (
                            <button
                              type="button"
                              onClick={() => handleStartEditMeal(meal)}
                              aria-label={`Edit ${meal.dishName}`}
                              title="Edit meal plan"
                              className="rounded p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 hover:text-teal-800 dark:hover:text-teal-300"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                          {confirmDeleteMealId === meal.id ? (
                            <div className="inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-1.5 py-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteMeal(meal.id);
                                  setConfirmDeleteMealId(null);
                                  setFeedback(`Removed "${meal.dishName}" from meal plan.`);
                                  setTimeout(() => setFeedback(null), 3000);
                                }}
                                className="text-[10px] font-bold text-red-700 dark:text-red-300 hover:underline"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMealId(null)}
                                className="text-[10px] font-medium text-slate-600 dark:text-slate-400 hover:underline"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMealId(meal.id)}
                              aria-label={`Delete ${meal.dishName}`}
                              title="Delete meal plan"
                              className="rounded p-1 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-700 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                        {meal.dishName}
                      </p>

                      {meal.selections && (
                        <div className="space-y-0.5 text-[10px] text-slate-600 dark:text-slate-400">
                          {MEAL_PLAN_CATEGORIES.map((cat) => {
                            const items = meal.selections?.[cat];
                            if (!items || items.length === 0) return null;
                            return (
                              <p key={cat} className="leading-snug">
                                <span>{MEAL_CATEGORY_EMOJI[cat]} </span>
                                <span className="font-semibold text-slate-700 dark:text-slate-300">{cat}:</span>{' '}
                                {items.join(', ')}
                              </p>
                            );
                          })}
                        </div>
                      )}

                      <p className="text-[11px] text-slate-500 dark:text-slate-400">👩‍🍳 Cook: {meal.cookName}</p>
                      {meal.notes && (
                        <p className="text-[10px] italic text-slate-500 dark:text-slate-400">📝 {meal.notes}</p>
                      )}

                      {/* Mum-Only Meal Plan Validation Status & Button */}
                      <div className="pt-1 border-t border-black/5 dark:border-white/10 space-y-1.5">
                        <p
                          className={`text-[10px] font-semibold ${
                            meal.validated ? 'text-emerald-800 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {meal.validated
                            ? `✅ Validated by ${meal.validatedBy ?? 'Mum'}`
                            : "⏳ Pending Mum's Validation"}
                        </p>
                        <button
                          type="button"
                          disabled={!isMum}
                          onClick={() => onToggleMealValidated(meal.id)}
                          title={
                            isMum
                              ? meal.validated
                                ? 'Revoke meal plan validation'
                                : 'Validate meal plan as Mum'
                              : 'Only Mum can Validate a meal plan'
                          }
                          className={`inline-flex w-full items-center justify-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold transition-colors ${
                            meal.validated
                              ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-100 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-200 hover:bg-emerald-200 dark:hover:bg-emerald-900/70 disabled:opacity-60'
                              : isMum
                              ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-950 dark:text-indigo-200 hover:bg-indigo-700 hover:text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {isMum ? (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Lock className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>
                            {meal.validated
                              ? 'Validated ✓'
                              : isMum
                              ? 'Validate Meal Plan'
                              : 'Mum Only'}
                          </span>
                        </button>
                      </div>

                      {meal.ingredients.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSendIngredients(meal)}
                          className="inline-flex w-full items-center justify-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-teal-900 dark:hover:bg-teal-700 hover:text-white hover:border-teal-900 dark:hover:border-teal-700 transition-colors"
                        >
                          <ShoppingCart className="h-3 w-3" aria-hidden="true" />
                          <span>Add to Shopping List</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* All Planned Meals Overview Section */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white shrink-0">
              📋
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                All Planned Meals ({meals.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete log of scheduled household meals with edit and delete options.
              </p>
            </div>
          </div>
        </div>

        {meals.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No meals planned yet. Use the planner above to add meals.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 font-semibold text-slate-700 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Slot</th>
                  <th className="px-3 py-2.5">Dish / Menu</th>
                  <th className="px-3 py-2.5">Cook</th>
                  <th className="px-3 py-2.5">Validation</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {meals.slice().sort((a, b) => b.date.localeCompare(a.date)).map((meal) => (
                  <tr key={meal.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {meal.date}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-teal-900 dark:text-teal-300">
                      {SLOT_EMOJI[meal.slot]} {meal.slot}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                      {meal.dishName}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                      {meal.cookName}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-semibold ${
                          meal.validated
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                            : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {meal.validated ? `✓ Validated (${meal.validatedBy ?? 'Mum'})` : 'Pending'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right space-x-2">
                      {onUpdateMeal && (
                        <button
                          type="button"
                          onClick={() => handleStartEditMeal(meal)}
                          className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteMeal(meal.id)}
                        className="inline-flex items-center gap-1 rounded bg-red-50 dark:bg-red-950/50 px-2 py-1 text-[11px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Meal Modal */}
      {editingMeal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingMeal(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-meal-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2
                  id="edit-meal-modal-title"
                  className="font-display text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Edit Planned Meal
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Update the scheduled slot, cook, dish name, notes, or 6-category menu items.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMeal(null)}
                aria-label="Close edit meal dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveEditMeal} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="edit-meal-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Date
                  </label>
                  <input
                    id="edit-meal-date"
                    type="date"
                    required
                    value={editMealDate}
                    onChange={(e) => setEditMealDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-meal-slot"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Meal Slot
                  </label>
                  <select
                    id="edit-meal-slot"
                    value={editMealSlot}
                    onChange={(e) => setEditMealSlot(e.target.value as MealSlot)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  >
                    {SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {SLOT_EMOJI[slot]} {slot}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="edit-meal-cook"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Assigned Cook
                  </label>
                  <select
                    id="edit-meal-cook"
                    value={editMealCook}
                    onChange={(e) => setEditMealCook(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  >
                    {cookableMembers.map((m) => (
                      <option key={m.id} value={m.name}>
                        {m.accountLabel ? `${m.name} (${m.accountLabel})` : m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-meal-dish"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Dish / Menu Summary
                  </label>
                  <input
                    id="edit-meal-dish"
                    type="text"
                    required
                    value={editMealDishName}
                    onChange={(e) => setEditMealDishName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-meal-notes"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Preparation Notes
                  </label>
                  <input
                    id="edit-meal-notes"
                    type="text"
                    value={editMealNotes}
                    onChange={(e) => setEditMealNotes(e.target.value)}
                    placeholder="Optional notes"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {MEAL_PLAN_CATEGORIES.map((category) => {
                  const selectedForCat = editMealSelections[category] ?? [];
                  const options = MEAL_PLAN_CATALOG[category];
                  return (
                    <div
                      key={category}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 p-2.5 space-y-1.5"
                    >
                      <label
                        htmlFor={`edit-meal-cat-${category}`}
                        className="flex items-center justify-between text-[11px] font-semibold text-slate-800 dark:text-slate-200"
                      >
                        <span>
                          {MEAL_CATEGORY_EMOJI[category]} {category}
                        </span>
                        <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                          {selectedForCat.length}
                        </span>
                      </label>
                      <select
                        id={`edit-meal-cat-${category}`}
                        value=""
                        onChange={(e) => handleSelectEditCategoryItem(category, e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
                      >
                        <option value="">+ Add from {category}...</option>
                        {options.map((item) => (
                          <option key={item} value={item}>
                            {selectedForCat.includes(item) ? `✓ ${item}` : item}
                          </option>
                        ))}
                      </select>
                      {selectedForCat.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {selectedForCat.map((item) => (
                            <button
                              key={item}
                              type="button"
                              onClick={() => handleRemoveEditCategoryItem(category, item)}
                              className="inline-flex items-center gap-1 rounded border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-1.5 py-0.5 text-[10px] font-medium text-teal-950 dark:text-teal-200 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-300"
                            >
                              <span>{item}</span>
                              <X className="h-2.5 w-2.5" aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingMeal(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600"
                >
                  Save Meal Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
