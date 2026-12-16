import {
  AuditLogEntry,
  BillCategory,
  BillEntry,
  CategoryBudget,
  CoreRecipeTag,
  ExpenseEntry,
  FamilyAnnouncement,
  FamilyEvent,
  FamilyMember,
  HouseholdCategory,
  HouseholdRecipe,
  HouseholdRequest,
  HouseholdTask,
  HubPreferences,
  HubState,
  InventoryItem,
  LedgerAccount,
  LedgerTransaction,
  MailboxMessage,
  MealFoodCategory,
  MealPlanEntry,
  MemberNotification,
  MemberRights,
  RecipeTag,
  RecurringBillRule,
  ShoppingItem,
  SocialPost,
  PrayerRequest,
  SaccoDepositEntry,
  SaccoSavingsGoal,
  SaccoLoanEntry,
} from '../types/hub';
import { createSeedDeviceSyncs } from '../utils/deviceSync';
import { createDefaultNotificationPrefs } from '../utils/notifications';
import { ensureHouseholdSaccoWallets } from '../utils/saccoWallets';

export const MEAL_PLAN_CATEGORIES: MealFoodCategory[] = [
  'Food',
  'Sauce',
  'Vegetables & Local Greens',
  'Beverages & Drinks',
  'Fruits',
  'Snacks',
];

export const RECIPE_TAGS: CoreRecipeTag[] = [
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snacks',
  'Healthy',
  'Vegan',
  'Traditional',
  'Quick',
];

export const DEFAULT_HOUSEHOLD_RECIPES: HouseholdRecipe[] = [
  {
    id: 'rec-1',
    name: 'Matooke & Groundnut Paste (Ebinyebwa)',
    category: 'Food',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Healthy', 'Vegan', 'Traditional'],
    prepTime: '45 mins',
    ingredients: ['Green bananas (Matooke)', 'Groundnut paste', 'Tomatoes', 'Onions', 'Salt', 'Water'],
    instructions:
      'Peel and wash matooke cleanly. Wrap in banana leaves or place in a sufuria with water, tomatoes, onions, and salt. Cook on medium heat until tender, then mash smoothly. Whisk groundnut paste with warm water, simmer into a rich sauce, and pour over mashed matooke.',
  },
  {
    id: 'rec-2',
    name: 'Beef Stew with Posho (Ugali)',
    category: 'Sauce',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Traditional'],
    prepTime: '50 mins',
    ingredients: ['Beef chunks', 'Maize flour', 'Onions', 'Garlic', 'Tomatoes', 'Bell pepper', 'Cooking oil'],
    instructions:
      'Brown beef chunks with onions and garlic. Add diced tomatoes and bell peppers, simmering until tender and rich. For posho, boil water, slowly whisk in maize flour until firm, and stir continuously until fully cooked through.',
  },
  {
    id: 'rec-3',
    name: 'African Masala Tea & Crispy Samosas',
    category: 'Beverages & Drinks',
    type: 'Snack',
    tags: ['Breakfast', 'Snacks', 'Quick'],
    prepTime: '25 mins',
    ingredients: ['Black tea leaves', 'Fresh ginger', 'Cardamom pods', 'Fresh milk', 'Beef or vegetable samosas'],
    instructions:
      'Boil water with crushed fresh ginger and bruised cardamom. Add black tea leaves and fresh milk, simmering until rich and aromatic. Serve piping hot with freshly fried crispy samosas.',
  },
  {
    id: 'rec-4',
    name: 'Gonja (Roasted Plantain) & Roasted Groundnuts',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Snacks', 'Healthy', 'Vegan', 'Traditional', 'Quick'],
    prepTime: '20 mins',
    ingredients: ['Ripe yellow/black plantain (Gonja)', 'Shelled roasted groundnuts', 'Pinch of salt'],
    instructions:
      'Peel ripe gonja plantains, slice lengthwise or roast whole over charcoal or oven until golden brown, caramelized, and sweet. Serve warm alongside crunchy salted roasted groundnuts.',
  },
  {
    id: 'rec-5',
    name: 'Mandazi & Fresh Passion Fruit Juice',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Breakfast', 'Snacks', 'Traditional'],
    prepTime: '30 mins',
    ingredients: ['Wheat flour', 'Sugar', 'Baking powder', 'Cardamom powder', 'Milk', 'Passion fruit pulp'],
    instructions:
      'Mix flour, sugar, baking powder, and cardamom with milk into a soft dough. Roll out, cut into triangles, and fry in hot oil until golden brown. Blend fresh passion fruit pulp with water and sugar, strain, and serve chilled.',
  },
  {
    id: 'rec-6',
    name: 'Warm Millet Porridge & Boiled Eggs',
    category: 'Food',
    type: 'Dish',
    tags: ['Breakfast', 'Healthy', 'Traditional', 'Quick'],
    prepTime: '20 mins',
    ingredients: ['Millet flour', 'Fresh milk', 'Water', 'Eggs', 'Honey or brown sugar'],
    instructions:
      'Mix millet flour with cold water into a smooth paste, then stir gradually into simmering water/milk until velvety and cooked through. Serve warm with soft- or hard-boiled eggs for a high-protein breakfast.',
  },
  {
    id: 'rec-7',
    name: 'Steamed Tilapia & Local Nakati Greens',
    category: 'Vegetables & Local Greens',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Healthy', 'Traditional'],
    prepTime: '40 mins',
    ingredients: ['Fresh tilapia', 'Nakati greens', 'Doodo / Amaranth', 'Tomatoes', 'Onions', 'Lemon'],
    instructions:
      'Season tilapia lightly with lemon, tomatoes, and onions, then steam gently until flaky. Steam rinsed nakati and doodo greens with sliced onions for 6-8 minutes to preserve nutrients and serve together.',
  },
  {
    id: 'rec-8',
    name: 'Luwombo (Steamed Chicken or Beef in Banana Leaves)',
    category: 'Sauce',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Healthy', 'Traditional'],
    prepTime: '1 hr 30 mins',
    ingredients: ['Chicken or beef', 'Groundnut paste', 'Mushrooms', 'Tomatoes', 'Onions', 'Smoked banana leaves', 'Salt'],
    instructions:
      'Lightly brown chicken or beef with onions and tomatoes. Whisk groundnut paste with warm water and add mushrooms. Wrap the mixture tightly in smoked banana leaves tied with banana fiber, then steam gently over matooke or water for 60 minutes.',
  },
  {
    id: 'rec-9',
    name: 'Katogo (Matooke & Beef / Offals Breakfast)',
    category: 'Food',
    type: 'Dish',
    tags: ['Breakfast', 'Lunch', 'Traditional'],
    prepTime: '45 mins',
    ingredients: ['Matooke', 'Beef or offals (byenda)', 'Tomatoes', 'Onions', 'Green pepper', 'Garlic', 'Cooking oil'],
    instructions:
      'Sauté onions, garlic, green pepper, and tomatoes, then simmer tender beef or pre-boiled offals into a rich broth. Add peeled whole matooke fingers directly into the sauce and cook on medium-low heat until soft and infused.',
  },
  {
    id: 'rec-10',
    name: 'Posho & Red Bean Stew (Ebijanjaalo)',
    category: 'Sauce',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Healthy', 'Vegan', 'Traditional'],
    prepTime: '55 mins',
    ingredients: ['Maize flour', 'Boiled red beans', 'Tomatoes', 'Onions', 'Carrots', 'Garlic', 'Salt'],
    instructions:
      'Fry onions, garlic, diced carrots, and tomatoes until thick. Fold in tender boiled beans with a splash of bean broth and simmer 15 minutes. Serve hot alongside firm steamed posho.',
  },
  {
    id: 'rec-11',
    name: 'Kalo (Millet Bread) & Smoked Tilapia in G-Nut Sauce',
    category: 'Food',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Healthy', 'Traditional'],
    prepTime: '45 mins',
    ingredients: ['Millet flour', 'Cassava flour', 'Smoked tilapia', 'Groundnut paste', 'Tomatoes', 'Onions'],
    instructions:
      'Simmer flaked smoked tilapia with tomatoes and onions in whisked groundnut sauce. Boil water in a heavy pot, blend millet and cassava flour, and mingle vigorously until smooth, springy kalo forms.',
  },
  {
    id: 'rec-12',
    name: 'Ugandan Goat Pilau Rice',
    category: 'Food',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Traditional'],
    prepTime: '1 hr',
    ingredients: ['Rice', 'Goat meat', 'Pilau masala', 'Garlic', 'Ginger', 'Onions', 'Tomatoes'],
    instructions:
      'Braise tender goat meat with caramelized onions, garlic, ginger, tomatoes, and pilau spices. Stir in washed rice and rich meat stock, cover tightly, and steam on low heat until fluffy and fragrant.',
  },
  {
    id: 'rec-13',
    name: 'Steamed Sweet Potatoes & Cowpeas / Pigeon Peas',
    category: 'Food',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Healthy', 'Vegan', 'Traditional'],
    prepTime: '50 mins',
    ingredients: ['Sweet potatoes', 'Cowpeas or pigeon peas', 'Groundnut paste', 'Onions', 'Tomatoes', 'Salt'],
    instructions:
      'Steam washed sweet potatoes over banana leaves until fork-tender. Simmer pre-soaked cowpeas or pigeon peas with tomatoes, onions, and a spoonful of groundnut paste for a hearty, protein-rich meal.',
  },
  {
    id: 'rec-14',
    name: 'Boiled Cassava & Silver Fish (Mukene) Stew',
    category: 'Sauce',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Healthy', 'Traditional'],
    prepTime: '40 mins',
    ingredients: ['Fresh cassava', 'Silver fish (Mukene)', 'Groundnut paste', 'Tomatoes', 'Onions', 'Green pepper'],
    instructions:
      'Rinse and dry-roast mukene lightly until crisp, then simmer in tomato-onion or groundnut sauce with green pepper. Serve alongside tender boiled or steamed cassava tubers.',
  },
  {
    id: 'rec-15',
    name: 'Irish Potatoes Katogo & Sukuma Wiki',
    category: 'Food',
    type: 'Dish',
    tags: ['Breakfast', 'Lunch', 'Dinner', 'Healthy', 'Traditional'],
    prepTime: '35 mins',
    ingredients: ['Irish potatoes', 'Sukuma wiki', 'Tomatoes', 'Onions', 'Carrots', 'Beef or beans'],
    instructions:
      'Sauté onions, carrots, and tomatoes, then add peeled Irish potatoes and beef or beans with water to simmer until creamy. Quickly stir-fry shredded sukuma wiki on the side for freshness.',
  },
  {
    id: 'rec-16',
    name: 'Yams (Balugu), Pumpkin & Doodo with Avocado',
    category: 'Vegetables & Local Greens',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Healthy', 'Vegan', 'Traditional'],
    prepTime: '45 mins',
    ingredients: ['Yams', 'Pumpkin', 'Doodo / Amaranth', 'Avocado', 'Onions', 'Salt'],
    instructions:
      'Steam sliced yams and pumpkin wedges wrapped in banana leaves until tender. Lightly steam doodo greens with onions and salt, and plate with fresh sliced ripe avocado.',
  },
  {
    id: 'rec-17',
    name: 'Pan-Seared Nile Perch (Emputa) & Cabbage Slaw',
    category: 'Sauce',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Healthy'],
    prepTime: '35 mins',
    ingredients: ['Nile perch', 'Lemons', 'Garlic', 'Tomatoes', 'Cabbage', 'Carrots', 'Rice'],
    instructions:
      'Marinate Nile perch fillets with lemon juice, crushed garlic, and salt, then pan-sear until golden and flaky. Serve with steamed rice and crisp shredded cabbage-carrot salad.',
  },
  {
    id: 'rec-18',
    name: 'Traditional Local Greens Trio (Bugga, Jobyo & Pumpkin Leaves)',
    category: 'Vegetables & Local Greens',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Healthy', 'Vegan', 'Traditional', 'Quick'],
    prepTime: '25 mins',
    ingredients: ['Bugga', 'Jobyo', 'Pumpkin leaves', 'Groundnut paste', 'Tomatoes', 'Onions'],
    instructions:
      'Destalk and wash bugga, jobyo, and tender pumpkin leaves carefully. Steam over medium heat, then fold into a sautéed tomato-onion base or enriched groundnut sauce for 5 minutes.',
  },
  {
    id: 'rec-19',
    name: 'Spiced Roast Pork (Kambuzi) & Matooke Fingers',
    category: 'Sauce',
    type: 'Dish',
    tags: ['Lunch', 'Dinner', 'Traditional'],
    prepTime: '55 mins',
    ingredients: ['Pork', 'Matooke', 'Onions', 'Tomatoes', 'Green pepper', 'Garlic', 'Lime'],
    instructions:
      'Slow-roast or pan-fry seasoned pork strips with garlic and lime until crisp on the edges, tossing with sliced onions, tomatoes, and green pepper. Serve hot with roasted or steamed matooke.',
  },
  {
    id: 'rec-20',
    name: 'Sautéed Beef Liver & Soft Chapati',
    category: 'Sauce',
    type: 'Dish',
    tags: ['Breakfast', 'Lunch', 'Dinner', 'Quick'],
    prepTime: '25 mins',
    ingredients: ['Liver', 'Onions', 'Green pepper', 'Tomatoes', 'Garlic', 'Chapati'],
    instructions:
      'Slice beef liver into thin strips and flash-fry with garlic, onions, green pepper, and tomatoes for 6-8 minutes so it stays tender. Serve immediately with warm flaky chapati.',
  },
  {
    id: 'rec-21',
    name: 'Crispy Fried Grasshoppers (Nsenene) & White Ants (Enswa)',
    category: 'Sauce',
    type: 'Snack',
    tags: ['Snacks', 'Dinner', 'Traditional', 'Quick'],
    prepTime: '25 mins',
    ingredients: ['Grasshoppers / Nsenene', 'White ants / Enswa', 'Onions', 'Salt', 'Lemon'],
    instructions:
      'Clean and pluck wings and legs from nsenene thoroughly. Dry-fry in their own natural oils with sliced onions and salt until crunchy and golden brown, finishing with a squeeze of fresh lemon.',
  },
  {
    id: 'rec-22',
    name: 'Ugandan Rolex (Chapati & Vegetable Omelet Wrap)',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Breakfast', 'Lunch', 'Snacks', 'Traditional', 'Quick'],
    prepTime: '15 mins',
    ingredients: ['Chapati', 'Eggs', 'Cabbage', 'Tomatoes', 'Onions', 'Green pepper', 'Cooking oil'],
    instructions:
      'Beat eggs with finely shredded cabbage, diced tomatoes, onions, green pepper, and a pinch of salt. Fry into a thin golden omelet, lay a warm chapati directly on top, and roll tightly together.',
  },
  {
    id: 'rec-23',
    name: 'Kikomando (Chopped Chapati & Fried Beans)',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Breakfast', 'Lunch', 'Snacks', 'Vegan', 'Traditional', 'Quick'],
    prepTime: '20 mins',
    ingredients: ['Chapati', 'Beans', 'Tomatoes', 'Onions', 'Avocado', 'Salt'],
    instructions:
      'Dice warm soft chapati into bite-sized squares. Ladle hot spiced fried red beans generously over the chopped chapati and top with sliced ripe avocado.',
  },
  {
    id: 'rec-24',
    name: 'Flaky Layered Ugandan Chapati',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Breakfast', 'Snacks', 'Dinner', 'Vegan', 'Traditional'],
    prepTime: '35 mins',
    ingredients: ['Wheat flour', 'Warm water', 'Cooking oil', 'Salt', 'Sugar', 'Carrots (optional)'],
    instructions:
      'Knead flour, salt, sugar, and warm water into a soft elastic dough and rest 15 minutes. Roll into rounds, brush with oil, coil into spirals, flatten again, and pan-fry until golden and layered.',
  },
  {
    id: 'rec-25',
    name: 'Kabalagala (Sweet Banana & Cassava Pancakes)',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Breakfast', 'Snacks', 'Vegan', 'Traditional', 'Quick'],
    prepTime: '25 mins',
    ingredients: ['Apple bananas / Ndiizi', 'Cassava flour', 'Pinch of salt', 'Cooking oil'],
    instructions:
      'Mash very ripe ndiizi bananas into a smooth purée and mix with cassava flour until a soft non-sticky dough forms. Flatten into small round discs and pan-fry in hot oil until golden brown on both sides.',
  },
  {
    id: 'rec-26',
    name: 'Muchomo (Charcoal Beef Skewers) & Cassava Chips',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Lunch', 'Dinner', 'Snacks', 'Traditional'],
    prepTime: '40 mins',
    ingredients: ['Beef', 'Cassava chips', 'Garlic', 'Ginger', 'Lemon', 'Onions'],
    instructions:
      'Marinate beef cubes in garlic, ginger, oil, and lemon, thread onto skewers, and grill until smoky and juicy. Deep-fry salted cassava chips until crisp and serve together.',
  },
  {
    id: 'rec-27',
    name: 'Roasted & Boiled Maize (Kasooli) with Avocado',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Snacks', 'Healthy', 'Vegan', 'Traditional'],
    prepTime: '30 mins',
    ingredients: ['Maize cobs', 'Water', 'Salt', 'Avocado'],
    instructions:
      'Boil tender maize cobs in lightly salted water until plump, or roast slowly over charcoal rotating evenly for smoky kernels. Enjoy warm alongside fresh sliced avocado.',
  },
  {
    id: 'rec-28',
    name: 'Boiled Groundnuts & Sweet Ndiizi Bananas',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Snacks', 'Healthy', 'Vegan', 'Traditional'],
    prepTime: '35 mins',
    ingredients: ['Boiled groundnuts', 'Apple bananas / Ndiizi', 'Salt', 'Water'],
    instructions:
      'Wash fresh unshelled groundnuts thoroughly and boil in salted water for 30 minutes until tender inside. Drain and serve warm with naturally sweet ripe ndiizi bananas.',
  },
  {
    id: 'rec-29',
    name: 'Simsim (Sesame) Candy Balls & Crispy Potato Chips',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Snacks', 'Vegan', 'Traditional', 'Quick'],
    prepTime: '25 mins',
    ingredients: ['Simsim (sesame seeds)', 'Honey or sugar', 'Potato chips', 'Salt'],
    instructions:
      'Toast simsim seeds until fragrant and toss into melted honey or caramelized sugar, rolling into crunchy snack balls once cool. Serve alongside freshly fried crispy potato chips.',
  },
  {
    id: 'rec-30',
    name: 'Ugandan Daddies & Buttery Family Popcorn',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Snacks', 'Quick'],
    prepTime: '25 mins',
    ingredients: ['Wheat flour', 'Sugar', 'Milk', 'Nutmeg', 'Popcorn', 'Cooking oil'],
    instructions:
      'Knead spiced dough with flour, milk, sugar, and nutmeg, cut into tiny bite-sized cubes (Daddies), and fry until golden and crisp. Pop salted maize kernels in a covered pot for movie or family tea time.',
  },
  {
    id: 'rec-31',
    name: 'Boiled Cassava, Sweet Potato & Boiled Eggs Snack Plate',
    category: 'Snacks',
    type: 'Snack',
    tags: ['Breakfast', 'Snacks', 'Healthy', 'Traditional'],
    prepTime: '30 mins',
    ingredients: ['Cassava', 'Sweet potato', 'Boiled eggs', 'Avocado', 'Tomatoes'],
    instructions:
      'Boil peeled cassava and sweet potato chunks in salted water until soft. Slice alongside hard-boiled eggs, fresh tomatoes, and avocado for a filling, wholesome mid-morning snack.',
  },
  {
    id: 'rec-32',
    name: 'Chilled Bushera & Tropical Fruit Medley',
    category: 'Beverages & Drinks',
    type: 'Beverage',
    tags: ['Breakfast', 'Snacks', 'Healthy', 'Vegan', 'Traditional', 'Quick'],
    prepTime: '20 mins',
    ingredients: ['Bushera', 'Mangoes', 'Pineapples', 'Pawpaw', 'Watermelon', 'Passion fruits'],
    instructions:
      'Chill freshly prepared millet-sorghum bushera drink and serve in tall glasses alongside a colorful platter of cubed Ugandan mangoes, pineapple, pawpaw, watermelon, and passion fruit.',
  },
  {
    id: 'rec-33',
    name: 'Ginger-Lemon-Honey Dawa Tea & Vegetable Omelet',
    category: 'Beverages & Drinks',
    type: 'Beverage',
    tags: ['Breakfast', 'Healthy', 'Quick'],
    prepTime: '15 mins',
    ingredients: ['Dawa tea', 'Fresh ginger', 'Lemons', 'Honey', 'Omelet', 'Spring onions'],
    instructions:
      'Steep crushed fresh ginger and lemon slices in hot water, sweeten with raw honey, and serve alongside a fluffy spring-onion vegetable omelet.',
  },
  {
    id: 'rec-34',
    name: 'Hibiscus & Tamarind Cooler with Roasted Maize',
    category: 'Beverages & Drinks',
    type: 'Beverage',
    tags: ['Snacks', 'Healthy', 'Vegan', 'Quick'],
    prepTime: '25 mins',
    ingredients: ['Hibiscus', 'Tamarind juice', 'Fresh ginger', 'Pineapple juice', 'Roasted maize'],
    instructions:
      'Simmer hibiscus petals with ginger and strain into tangy tamarind and pineapple juice. Chill well and serve over ice with warm roasted maize.',
  },
];

export function mergeCatalogRecipes(existingRecipes?: HouseholdRecipe[]): HouseholdRecipe[] {
  const catalogById = new Map(DEFAULT_HOUSEHOLD_RECIPES.map((r) => [r.id, r]));
  const existing = Array.isArray(existingRecipes) ? existingRecipes : [];
  const existingIds = new Set(existing.map((r) => r.id));

  const normalizedExisting = existing.map((rec) => {
    const rawTags = Array.isArray(rec.tags) ? rec.tags : [];
    const catalogMatch = !rec.isCustom ? catalogById.get(rec.id) : undefined;
    const mergedTags: RecipeTag[] = [];
    for (const t of rawTags) {
      if (typeof t === 'string' && t.trim() && !mergedTags.includes(t.trim())) {
        mergedTags.push(t.trim());
      }
    }
    if (catalogMatch) {
      for (const ct of catalogMatch.tags) {
        if (!mergedTags.includes(ct)) {
          mergedTags.push(ct);
        }
      }
    }
    return {
      ...rec,
      tags: mergedTags,
      ingredients: Array.isArray(rec.ingredients) ? [...rec.ingredients] : [],
    };
  });

  const missingDefaults = DEFAULT_HOUSEHOLD_RECIPES.filter((r) => !existingIds.has(r.id)).map(
    (r) => ({
      ...r,
      tags: [...r.tags],
      ingredients: [...r.ingredients],
    })
  );

  return [...normalizedExisting, ...missingDefaults];
}

export const DEFAULT_CORE_CATEGORY_BUDGETS: CategoryBudget[] = [
  { category: 'Bills & Utilities', monthlyLimit: 0 },
  { category: 'Kitchen', monthlyLimit: 0 },
  { category: 'Household', monthlyLimit: 0 },
  { category: 'School', monthlyLimit: 0 },
  { category: 'Personal', monthlyLimit: 0 },
  { category: 'Bathroom', monthlyLimit: 0 },
  { category: 'Bedroom', monthlyLimit: 0 },
  { category: 'Living Room', monthlyLimit: 0 },
  { category: 'General', monthlyLimit: 0 },
];

export const MEAL_PLAN_CATALOG: Record<MealFoodCategory, string[]> = {
  Food: [
    'Matooke',
    'Posho',
    'Sweet potatoes',
    'Irish potatoes',
    'Yams',
    'Rice',
    'Millet bread / Kalo',
    'Millet porridge',
    'Maize',
    'Chapati',
    'Pumpkins',
  ],
  Sauce: [
    'Beans',
    'Groundnuts',
    'Groundnut paste',
    'Peas',
    'Cowpeas',
    'Pigeon peas',
    'Soya beans',
    'Lentils',
    'Beef',
    'Goat meat',
    'Chicken',
    'Pork',
    'Tilapia',
    'Nile perch',
    'Silver fish / Mukene',
    'Eggs',
    'Milk',
    'Yoghurt',
    'Liver',
    'Grasshoppers / Nsenene',
    'White ants / Enswa',
  ],
  'Vegetables & Local Greens': [
    'Nakati',
    'Doodo / Amaranth',
    'Sukuma wiki',
    'Spinach',
    'Bugga',
    'Jobyo',
    'Pumpkin leaves',
    'Cassava leaves',
    'Cowpea leaves',
    'Cabbage',
    'Carrots',
    'Tomatoes',
    'Eggplant',
    'Green pepper',
    'Okra',
    'Onions',
    'Spring onions',
    'Cucumber',
    'Avocado',
    'Pumpkin',
  ],
  'Beverages & Drinks': [
    'African tea',
    'Black tea',
    'Combo porridge',
    'Coffee',
    'Millet porridge',
    'Maize porridge',
    'Bushera',
    'Fresh milk',
    'Yoghurt',
    'Passion fruit juice',
    'Pineapple juice',
    'Mango juice',
    'Watermelon juice',
    'Tamarind juice',
    'Cocktail juice',
    'Dawa tea',
    'Beetroot juice',
    'Hibiscus',
  ],
  Fruits: [
    'Bananas',
    'Sweet bananas / Bogoya',
    'Apple bananas / Ndiizi',
    'Mangoes',
    'Pineapples',
    'Passion fruits',
    'Watermelon',
    'Pawpaw',
    'Oranges',
    'Tangerines',
    'Lemons',
    'Guavas',
    'Jackfruit',
    'Avocados',
    'Sugarcane',
    'Tamarind',
    'African eggplant fruits',
    'Soursop',
    'Tree tomatoes',
    'Berries',
    'Coconuts',
  ],
  Snacks: [
    'Samosas',
    'Chapati',
    'Rolex',
    'Mandazi',
    'Gonja / roasted plantain',
    'Roasted groundnuts',
    'Boiled groundnuts',
    'Roasted maize',
    'Boiled maize',
    'Cassava chips',
    'Potato chips',
    'Crisps',
    'Popcorn',
    'Simsim',
    'Boiled eggs',
    'Cassava',
    'Sweet potato',
    'Pancakes',
    'Omelet',
  ],
};

export function isMumMember(
  member?: Pick<FamilyMember, 'id' | 'accountLabel' | 'role' | 'isAdmin'> | null
): boolean {
  if (!member) return false;
  const label = (member.accountLabel ?? '').toLowerCase();
  return member.id === 'mem-2' || label.includes('mum');
}

export function isHeadOfHouseMember(
  member?: Pick<FamilyMember, 'id' | 'accountLabel' | 'role' | 'isAdmin' | 'name' | 'firstName' | 'email'> | null
): boolean {
  if (!member) return false;
  const emailLower = (member.email ?? '').trim().toLowerCase();
  const roleLower = (member.role ?? '').trim().toLowerCase();
  if (
    member.id === 'mem-admin' ||
    member.id.startsWith('mem-admin-') ||
    roleLower === 'system administrator' ||
    emailLower === 'innocent.basaliza@homemanagementhub.local' ||
    emailLower === 'homemanagement-hub.com'
  ) {
    return false;
  }
  const label = (member.accountLabel ?? '').toLowerCase();
  return (
    roleLower === 'head of household' ||
    label.includes('head of house') ||
    label.includes('dad') ||
    member.id === 'mem-1'
  );
}

export function isDadMember(
  member?: Pick<FamilyMember, 'id' | 'accountLabel' | 'role' | 'isAdmin' | 'name' | 'firstName' | 'email'> | null
): boolean {
  return isHeadOfHouseMember(member);
}

export function composeFullName(
  firstName?: string,
  middleName?: string,
  surname?: string
): string {
  return [firstName, middleName, surname]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' ');
}

export function splitMemberNameParts(
  member?: Pick<FamilyMember, 'name' | 'firstName' | 'middleName' | 'surname'> | null
): { firstName: string; middleName: string; surname: string } {
  if (!member) {
    return { firstName: '', middleName: '', surname: '' };
  }
  if (member.firstName || member.surname) {
    return {
      firstName: (member.firstName ?? '').trim(),
      middleName: (member.middleName ?? '').trim(),
      surname: (member.surname ?? '').trim(),
    };
  }
  const tokens = member.name.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { firstName: '', middleName: '', surname: '' };
  if (tokens.length === 1) return { firstName: tokens[0], middleName: '', surname: '' };
  if (tokens.length === 2) return { firstName: tokens[0], middleName: '', surname: tokens[1] };
  return {
    firstName: tokens[0],
    middleName: tokens.slice(1, -1).join(' '),
    surname: tokens[tokens.length - 1],
  };
}

export const HOUSEHOLD_CATEGORIES: HouseholdCategory[] = [
  'Bathroom',
  'Bedroom',
  'Household',
  'Kitchen',
  'Living Room',
  'Personal',
  'School',
];

export const HOUSEHOLD_CATALOG: Record<HouseholdCategory, string[]> = {
  Bathroom: [
    'Bath Mat',
    'Bath Sponge / Loofah',
    'Bath Towel',
    'Bathing Bucket',
    'Bathroom / Tile Cleaner',
    'Bathroom Mirror',
    'Bathroom Organizer',
    'Bathroom Squeegee',
    'Dental Floss',
    'Drain Strainer / Hair Catcher',
    'Face Cloth / Washcloth',
    'Hair Conditioner',
    'Hand Towel',
    'Liquid Hand Wash',
    'Mouthwash',
    'Other Bathroom Requirements (Unlisted Items Only)',
    'Sanitary Disposal Bags',
    'Shampoo',
    'Shower Cap',
    'Shower Curtain & Rod',
    'Shower Gel',
    'Soap',
    'Soap Dish',
    'Toilet Brushes',
    'Toilet Cleaner',
    'Toilet Paper',
    'Toilet Paper Holder',
    'Toilet Plunger',
    'Toothbrush',
    'Toothbrush Holder',
    'Toothpaste',
    'Towel Rack / Hooks',
    'Wash Basin',
    'Water Scoop / Dipper',
  ],
  Bedroom: [
    'Bed',
    'Bedsheets',
    'Bedside Lamps',
    'Bedside Rug',
    'Bedside Tables',
    'Bedspread',
    'Blankets',
    'Chest of Drawers',
    'Clothes Storage Boxes',
    'Dressing Table',
    'Duvet',
    'Duvet cover',
    'Mattress',
    'Mattress Protector',
    'Mattress Topper',
    'Pillow',
    'Pillowcase',
    'Portable Wardrobe',
    'Under-bed Storage Bags',
  ],
  Household: [
    'Basic Tool Kit',
    'Batteries',
    'Broom',
    'Bulb',
    'Cleaning Cloths',
    'Clothes Pegs',
    'Curtains & Mosquito Nets',
    'Disinfectants',
    'Door Mat',
    'Drying Rack / Clothesline',
    'Dusting Brush',
    'Dustpans',
    'Extension Cables',
    'Fabric Softener',
    'Fire Extinguisher',
    'First Aid Kit',
    'General Cleaning Bucket',
    'Hangers',
    'Heater',
    'Home Network',
    'Insect Repellent / Mosquito Control',
    'Ironing Board',
    'Irons',
    'Laundry Baskets',
    'Laundry Detergents',
    'Laundry Soap',
    'Mop (Spinning)',
    'Other Household Requirements (Unlisted Items Only)',
    'Padlocks & Spare Keys',
    'Rechargeable Batteries & Charger',
    'Rechargeable Emergency Light',
    'Rubber Cleaning Gloves',
    'Rubbish Bin Liners',
    'Scrubbing Brush',
    'Sewing Repair Kit',
    'Smoke Alarm',
    'Stain Remover',
    'Step Ladder',
    'Torch / Flashlight',
    'Trouser Hangers (Pant Pegs)',
    'Vacuum Cleaner',
    'Waste Bins (All Rooms)',
    'Water Storage Jerrycans',
  ],
  Kitchen: [
    'Avocados',
    'Baking Tray',
    'Bananas (Ripe)',
    'Beans',
    'Beef',
    'Blender',
    'Bottle Opener',
    'Bread',
    'Butter / Margarine',
    'Cabbage',
    'Can Opener',
    'Carrots',
    'Cassava',
    'Chicken',
    'Chopping Board (Wooden)',
    'Coffee',
    'Colander / Sieve',
    'Cooker / Stove',
    'Cooking Oil',
    'Cooking Spoons & Spatulas',
    'Cups',
    'Dish Rack (Over the Sink)',
    'Dishwashing Liquid',
    'Dishwashing Sponges',
    'Eggs',
    'Electric Grinder',
    'Fish',
    'Food Storage Containers',
    'Food Tongs',
    'Food Wrap / Aluminium Foil',
    'Fridge',
    'Frying Pans (Stainless Steel)',
    'Garlic',
    'Ginger',
    'Glasses (Water)',
    'Grater',
    'Green Peppers',
    'Groundnuts',
    'Irish Potatoes',
    'Juicer',
    'Kettle',
    'Kitchen Apron',
    'Kitchen Knives',
    'Kitchen Towels',
    'Ladle',
    'Lentils',
    'LPG Cylinder & Regulator',
    'Mangoes',
    'Matooke',
    'Measuring Cups & Spoons',
    'Milk',
    'Millet Flour',
    'Mixing Bowls',
    'Oats',
    'Onions',
    'Oranges',
    'Other Kitchen Requirements (Unlisted Items Only)',
    'Oven Gloves',
    'Pasta / Spaghetti',
    'Peas',
    'Pineapple',
    'Plates & Cutlery Set (Spoons, Forks & Knives)',
    'Posho (Maize Flour)',
    'Pumpkin',
    'Rice',
    'Rice Cooker',
    'Rolling Pin',
    'Salt',
    'Saucepans',
    'Serving Dishes',
    'Simsim (Sesame Seeds)',
    'Sorghum Flour',
    'Spices & Seasonings',
    'Spinach',
    'Stockpots (Large Cooking Pots)',
    'Sugar',
    'Sukuma Wiki',
    'Sweet Potatoes',
    'Tea Leaves',
    'Thermos Flask',
    'Toaster',
    'Tomato Paste',
    'Tomatoes',
    'Vegetable Peeler',
    'Water Jugs',
    'Water Purifier',
    'Wheat Flour',
  ],
  'Living Room': [
    'African Milk Bush (small pot)',
    'Aloe Vera (small pot)',
    'Basil (small pot)',
    'Bookshelves',
    'Cable Organizer',
    'Carpets (Large Floor Coverings)',
    'Coasters',
    'Coffee Table (Centre Table)',
    'Console Tables',
    'Curtain Rods & Brackets',
    'Cushion Covers',
    'Cushions',
    'Decoders',
    'Decorative Lamps',
    'Decorative Mirrors',
    'Display Cabinets',
    'Family Photo Frames',
    'Ferns (small pot)',
    'Floating Shelf',
    'Home Theatre System',
    'Jasmine (small pot)',
    'Lavender (small pot)',
    'Lucky Bamboo (small pot)',
    'Money Maker (small pot)',
    'Ottoman / Footstool',
    'Peace Lily (small pot)',
    'Remote Controls',
    'Rosemary (small pot)',
    'Rue (small pot)',
    'Rugs (Small Accent Rugs)',
    'Sage (small pot)',
    'Shoe Racks',
    'Side Tables',
    'Single Chairs',
    'Smart TV',
    'Snake Plant (small pot)',
    'Sofa Covers',
    'Sofa Set',
    'Soundbar',
    'Speakers',
    'Spider Plant (small pot)',
    'Streaming Devices',
    'Table Runner',
    'Throw Blanket',
    'TV Brackets',
    'TV Stands',
    'Vases',
    'Voltage Stabilizers',
    'Wall Art',
    'Wall Clocks',
  ],
  Personal: [
    'Accessories',
    'Airtime',
    'Body Lotion',
    'Clothing (Excluding School Uniforms)',
    'Comb / Hairbrush',
    'Deodorant',
    'Handbag / Wallet',
    'Handkerchiefs',
    'Nail Clippers',
    'Nightwear / Pyjamas',
    'Other Hair Care Products (Excluding Bathroom Toiletries)',
    'Other Personal Hygiene Products (Excluding Bathroom Toiletries)',
    'Phone Charger',
    'Power Bank',
    'Sanitary Pads / Tampons',
    'Shaving Cream',
    'Shaving Razor',
    'Shoes (Excluding School Shoes)',
    'Skin Care Products',
    'Slippers',
    'Socks (Excluding School Socks)',
    'Sunscreen',
    'Umbrella',
    'Underwear',
  ],
  School: [
    'Art Paints & Brushes',
    'Book Covers',
    'Calculator',
    'Colour Pencils',
    'Crayons',
    'Drawing Books',
    'Drawing Paper',
    'Erasers',
    'Exercise Books',
    'Folders / Document Wallets',
    'Glue Stick',
    'Lunch Boxes',
    'Mathematical Sets',
    'Name Labels',
    'Pencil Case',
    'Pencils',
    'Pens',
    'Rulers',
    'School Bag',
    'School Belt / Tie',
    'School Shoes',
    'School Socks',
    'School Sportswear',
    'School Sweater / Cardigan',
    'School Uniforms',
    'Scissors (Child-safe)',
    'Sharpeners',
    'Textbooks',
    'Water Bottles',
  ],
};

export const BILL_CATEGORIES: BillCategory[] = [
  'Electricity(UEDCL)',
  'Water(NWSC)',
  'Rent',
  'Garbage Collection',
  'Home Internet',
  'Television Subscription',
  'Security',
  'School fees',
];

export interface DailySpiritualPrayer {
  id: string;
  title: string;
  shortLabel: string;
  tradition: string;
  occasion: string;
  excerpt: string;
  paragraphs: string[];
  reflection: string;
  assignedDayOfWeek?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  assignedWeekday?: string;
  scriptureVerse?: string;
  intercessions?: string[];
  closingBlessing?: string;
}

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const OUR_FATHER_PRAYER =
  'Our Father, who art in heaven, hallowed be Thy name; Thy kingdom come; Thy will be done on earth as it is in heaven. Give us this day our daily bread; and forgive us our trespasses as we forgive those who trespass against us; and lead us not into temptation, but deliver us from evil. Amen.';

export const HAIL_MARY_PRAYER =
  'Hail Mary, full of grace, the Lord is with thee. Blessed art thou among women, and blessed is the fruit of thy womb, Jesus. Holy Mary, Mother of God, pray for us sinners, now and at the hour of our death. Amen.';

export const GLORY_BE_PRAYER =
  'Glory be to the Father, and to the Son, and to the Holy Spirit. As it was in the beginning, is now, and ever shall be, world without end. Amen.';

export const O_MY_JESUS_PRAYER =
  'O My Jesus, forgive us our sins, save us from the fires of hell, lead all souls to Heaven, especially those in most need of Your mercy. Amen.';

export const WEEKLY_SAINT_PRAYERS: DailySpiritualPrayer[] = [
  {
    id: 'prayer-padre-pio',
    assignedDayOfWeek: 0,
    assignedWeekday: 'Sunday',
    title: 'Prayer of St. Padre Pio (Stay With Me, Lord)',
    shortLabel: 'St. Padre Pio',
    tradition: 'Capuchin Devotion',
    occasion: 'Sunday · Eucharistic Presence & Gratitude',
    excerpt:
      'Stay with me, Lord, for it is necessary to have You present so that I do not forget You. Stay with me, Lord, because I am weak.',
    paragraphs: [
      'Stay with me, Lord, for it is necessary to have You present so that I do not forget You. You know how easily I abandon You. Stay with me, Lord, because I am weak and I need Your strength, that I may not fall so often.',
      'Stay with me, Lord, for You are my life, and without You, I am without fervor. Stay with me, Lord, for You are my light, and without You, I am in darkness. Stay with me, Lord, to show me Your will.',
      'Stay with me, Lord, so that I hear Your voice and follow You. Stay with me, Lord, for I desire to love You very much, and always be in Your company. Stay with me, Lord, if You wish me to be faithful to You.',
      'Stay with me, Jesus, for it is getting late and the day is coming to a close, and life passes; death, judgment, eternity approaches. Stay with me tonight and always, and bless our family with Your sacred peace. Amen.',
    ],
    reflection:
      'Assigned for Sunday — St. Pio of Pietrelcina’s beloved prayer inviting Christ to remain at the center of our worship, thoughts, and family life.',
  },
  {
    id: 'prayer-benedict',
    assignedDayOfWeek: 1,
    assignedWeekday: 'Monday',
    title: 'Prayer of St. Benedict (Medal of Protection)',
    shortLabel: 'St. Benedict',
    tradition: 'Benedictine Intercession',
    occasion: 'Monday · Home Blessing & Work Protection',
    excerpt:
      'Crux sacra sit mihi lux / Non draco sit mihi dux — May the Holy Cross be my light, and let not darkness guide our household.',
    paragraphs: [
      'Crux sacra sit mihi lux! Non draco sit mihi dux! Vade retro satana! Nunquam suade mihi vana! Sunt mala quae libas. Ipse venena bibas.',
      'May the Holy Cross be my light; may the dragon never be my guide. Begone, Satan! Never tempt me with your vanities. What you offer me is evil; drink the poison yourself.',
      'Almighty and merciful Father, through the intercession of St. Benedict, bless this household and every member of our family. Shield our coming in and our going out, grant us peace in our work, wisdom in our choices, and steadfast faithfulness under the light of the Cross of Christ. Amen.',
    ],
    reflection:
      'Assigned for Monday — Prayed at the start of the workweek to entrust the home and daily labor to Christ’s peace and protection.',
  },
  {
    id: 'prayer-michael',
    assignedDayOfWeek: 2,
    assignedWeekday: 'Tuesday',
    title: 'Prayer to St. Michael the Archangel',
    shortLabel: 'St. Michael',
    tradition: 'Archangel Intercession',
    occasion: 'Tuesday · Courage & Spiritual Defense',
    excerpt:
      'Saint Michael the Archangel, defend us in battle. Be our protection against the wickedness and snares of the devil.',
    paragraphs: [
      'Saint Michael the Archangel, defend us in battle. Be our protection against the wickedness and snares of the devil. May God rebuke him, we humbly pray, and do thou, O Prince of the heavenly hosts, by the power of God, cast into hell Satan and all the evil spirits who prowl about the world seeking the ruin of souls.',
      'O Glorious Prince of the Heavenly Host, guard our family home from division, fear, and discouragement, and strengthen each member of our household to walk courageously in truth and charity. Amen.',
    ],
    reflection:
      'Assigned for Tuesday — A classic prayer of strength and guardianship for families seeking courage, peace, and unity at home.',
  },
  {
    id: 'prayer-joseph',
    assignedDayOfWeek: 3,
    assignedWeekday: 'Wednesday',
    title: 'Prayer to St. Joseph (Guardian of the Home)',
    shortLabel: 'St. Joseph',
    tradition: 'Holy Family Patronage',
    occasion: 'Wednesday · Family Stewardship & Faithful Labor',
    excerpt:
      'O Blessed St. Joseph, foster father of our Savior, watch over our household with quiet strength, diligence, and peace.',
    paragraphs: [
      'O Blessed St. Joseph, foster father of our Savior Jesus Christ and chaste spouse of the Virgin Mary, we entrust our household to your faithful guardianship today.',
      'As you watched over the Holy Family at Nazareth with quiet strength, honest labor, and humble obedience, obtain for us diligence in our work, wisdom in our household stewardship, and peace among every member under our roof.',
      'Watch over our comings and goings, protect our family in body and soul, and lead us ever closer to Jesus and Mary. Amen.',
    ],
    reflection:
      'Assigned for Wednesday — Traditionally dedicated to St. Joseph, Patron of the Universal Church and Guardian of Christian Families.',
  },
  {
    id: 'prayer-thomas-aquinas',
    assignedDayOfWeek: 4,
    assignedWeekday: 'Thursday',
    title: 'Prayer of St. Thomas Aquinas (Wisdom Before Work & Study)',
    shortLabel: 'St. Thomas Aquinas',
    tradition: 'Dominican Wisdom',
    occasion: 'Thursday · Clarity of Mind & Eucharistic Faith',
    excerpt:
      'Creator of all things, true Source of light and wisdom, graciously let a ray of Your brilliance guide our understanding.',
    paragraphs: [
      'Creator of all things, true Source of light and wisdom, lofty Origin of all being, graciously let a ray of Your brilliance penetrate into the darkness of our understanding.',
      'Take from our household the double darkness in which we were born, an obscurity of both sin and ignorance. Give us a sharp sense of understanding, a retentive memory, and the ability to grasp things correctly and fundamentally.',
      'Grant us the grace to express ourselves with clarity and charity, and perseverance in every task You set before us this day. Amen.',
    ],
    reflection:
      'Assigned for Thursday — Seeking clarity of thought, prudent household decisions, and gratitude for the gift of the Eucharist.',
  },
  {
    id: 'prayer-expedite',
    assignedDayOfWeek: 5,
    assignedWeekday: 'Friday',
    title: 'Prayer to St. Expedite (Urgent Aid)',
    shortLabel: 'St. Expedite',
    tradition: 'Martyr Intercession',
    occasion: 'Friday · Urgent Needs & Timely Decisions',
    excerpt:
      'Our Dear Martyr and Protector, Saint Expedite, you who know what is necessary and what is urgent, intercede for us today.',
    paragraphs: [
      'Our Dear Martyr and Protector, Saint Expedite, you who know what is necessary and what is urgently needed, I cast myself at your feet begging you to intercede with the Holy Trinity on our behalf, that by your grace our pressing request may be answered swiftly.',
      'Obtain for us clarity of mind, prompt help in our present need, and a heart never tempted to delay doing what is right and good. Grant that our family may remain grateful, patient, and faithful to God in every trial and blessing. Amen.',
    ],
    reflection:
      'Assigned for Friday — Offered when the household faces pressing deadlines, school or financial decisions, or needs requiring prompt grace.',
  },
  {
    id: 'prayer-therese',
    assignedDayOfWeek: 6,
    assignedWeekday: 'Saturday',
    title: 'Prayer of St. Thérèse of Lisieux (The Little Way)',
    shortLabel: 'St. Thérèse',
    tradition: 'Carmelite Little Way',
    occasion: 'Saturday · Gentle Love in Daily Duties',
    excerpt:
      'Teach our household to offer even the smallest tasks of this day with extraordinary love, patience, and quiet joy.',
    paragraphs: [
      'O Little St. Thérèse of the Child Jesus, who walked the Little Way of trustful surrender and ordinary love, teach our household to offer even the smallest tasks of this day for the glory of God.',
      'Help us to bear one another’s burdens patiently, to speak words that heal rather than wound, and to serve our family with quiet cheerfulness without seeking praise.',
      'Obtain for us a childlike confidence in our Heavenly Father’s mercy and fill our home with the gentle peace of Christ. Amen.',
    ],
    reflection:
      'Assigned for Saturday — Offering weekend chores, family fellowship, and hospitality with humble love.',
  },
];

export const SERENITY_PRAYER: DailySpiritualPrayer = {
  id: 'prayer-serenity',
  title: 'The Serenity Prayer',
  shortLabel: 'Serenity Prayer',
  tradition: 'Christian Devotion · Reinhold Niebuhr',
  occasion: 'Daily Peace, Courage & Wisdom',
  excerpt:
    'God, grant me the serenity to accept the things I cannot change, courage to change the things I can, and wisdom to know the difference.',
  scriptureVerse:
    'Do not be anxious about anything, but in every situation, by prayer and petition, with thanksgiving, present your requests to God. And the peace of God, which transcends all understanding, will guard your hearts and your minds in Christ Jesus. (Philippians 4:6-7)',
  paragraphs: [
    'God, grant me the serenity to accept the things I cannot change, courage to change the things I can, and wisdom to know the difference.',
    'Living one day at a time, enjoying one moment at a time; accepting hardships as the pathway to peace; taking, as He did, this sinful world as it is, not as I would have it.',
    'Trusting that He will make all things right if I surrender to His will; so that I may be reasonably happy in this life and supremely happy with Him forever and ever in the next. Amen.',
  ],
  reflection:
    'Prayed by our household when seeking calm trust, patient endurance, and wise action in daily responsibilities and decisions.',
};

export const CORE_SPIRITUAL_PRAYERS: DailySpiritualPrayer[] = WEEKLY_SAINT_PRAYERS;

export function getSaintPrayerForDayOfWeek(dayIndex: number): DailySpiritualPrayer {
  const safeIdx = ((dayIndex % WEEKLY_SAINT_PRAYERS.length) + WEEKLY_SAINT_PRAYERS.length) % WEEKLY_SAINT_PRAYERS.length;
  return WEEKLY_SAINT_PRAYERS[safeIdx];
}

export function getSaintPrayerForDate(date = new Date()): DailySpiritualPrayer {
  return getSaintPrayerForDayOfWeek(date.getDay());
}

const MORNING_DAILY_THEMES: {
  dayLabel: string;
  focus: string;
  opening: string;
  petition: string;
  scripture: string;
  intercessions: string[];
  closingBlessing: string;
}[] = [
  {
    dayLabel: 'Sunday — Day of the Resurrection',
    focus: 'Worship, Gratitude & Family Unity',
    opening:
      'Risen Lord Jesus, on this Sunday morning we praise You for the gift of new life, worship, and the unity of our household.',
    petition:
      'Bless our coming together in faith, renew our love for one another, and make our home a sanctuary of joy and hospitality.',
    scripture: 'This is the day the Lord has made; let us rejoice and be glad in it. (Psalm 118:24)',
    intercessions: [
      'For reverence and joy as our household gathers to worship and rest.',
      'For unity, patience, and warm hospitality around our family table.',
      'For grace to carry Sunday’s peace into the week ahead.',
    ],
    closingBlessing: 'May the Risen Lord fill our home with His light and joy today. Amen.',
  },
  {
    dayLabel: 'Monday — Wisdom in Work & School',
    focus: 'Diligence & Honest Stewardship',
    opening:
      'Heavenly Father, as a new week begins, we offer You the work of our hands, our studies, and every responsibility set before us.',
    petition:
      'Grant clarity of mind, integrity in our decisions, and cheerful perseverance as we serve You and our neighbors today.',
    scripture: 'Commit to the Lord whatever you do, and He will establish your plans. (Proverbs 16:3)',
    intercessions: [
      'For focus, wisdom, and diligence in all work and school duties today.',
      'For safety along every road as members travel to and from home.',
      'For honesty and kindness in all our dealings with others.',
    ],
    closingBlessing: 'May the Lord bless our going out and our coming in this Monday. Amen.',
  },
  {
    dayLabel: 'Tuesday — Courage & Steadfast Faith',
    focus: 'Strength Under Pressure',
    opening:
      'Almighty God, thank You for breathing fresh grace into this Tuesday morning and walking beside each member of our family.',
    petition:
      'Guard our hearts against anxiety, strengthen us to speak truth gently, and uphold those facing difficult tasks today.',
    scripture: 'The Lord is my strength and my shield; in Him my heart trusts. (Psalm 28:7)',
    intercessions: [
      'For calm courage whenever unexpected pressures arise today.',
      'For protection over every member of our household in body and mind.',
      'For strength to choose what is good even when it is difficult.',
    ],
    closingBlessing: 'May God surround our household with His strength and peace. Amen.',
  },
  {
    dayLabel: 'Wednesday — Patience & Kind Speech',
    focus: 'Midweek Renewal & Harmony',
    opening:
      'Lord of Compassion, at the midpoint of this week we pause to place our words, tempers, and calendars under Your gentle rule.',
    petition:
      'Help us listen quickly, forgive readily, and lift one another up with patience around our home and workplaces.',
    scripture: 'Let the morning bring me word of Your unfailing love, for I have put my trust in You. (Psalm 143:8)',
    intercessions: [
      'For gentle speech and attentive listening within our family.',
      'For renewed energy and perseverance at the midpoint of the week.',
      'For reconciliation wherever hearts feel strained or weary.',
    ],
    closingBlessing: 'May the peace of Christ guard every conversation in our home today. Amen.',
  },
  {
    dayLabel: 'Thursday — Gratitude & Generosity',
    focus: 'Daily Bread & Care for Others',
    opening:
      'Generous Provider, thank You for the food on our table, the shelter of this home, and every unseen mercy greeting us this Thursday.',
    petition:
      'Keep our hearts thankful, alert to anyone in need around us, and wise in stewarding our household resources.',
    scripture: 'Give thanks to the Lord, for He is good; His love endures forever. (Psalm 107:1)',
    intercessions: [
      'For thankful hearts that recognize God’s daily provision.',
      'For wisdom in managing our household finances and time.',
      'For generous eyes to notice and assist neighbors in need.',
    ],
    closingBlessing: 'May the blessing of God’s abundance overflow into generosity today. Amen.',
  },
  {
    dayLabel: 'Friday — Mercy & Perseverance',
    focus: 'Grace to Finish the Week Well',
    opening:
      'Merciful Jesus, remembering Your sacrifice on this Friday morning, we consecrate our family to Your redeeming love and humility.',
    petition:
      'Heal any weariness in body or spirit, bless our travels home, and teach us to carry one another’s burdens joyfully.',
    scripture: 'My grace is sufficient for you, for My power is made perfect in weakness. (2 Corinthians 12:9)',
    intercessions: [
      'For endurance to complete this week’s responsibilities faithfully.',
      'For healing and comfort for anyone in our family carrying heavy burdens.',
      'For safe return home for all family members this evening.',
    ],
    closingBlessing: 'May the mercy of Christ sustain and refresh our household today. Amen.',
  },
  {
    dayLabel: 'Saturday — Rest, Home & Fellowship',
    focus: 'Peaceful Stewardship & Preparation',
    opening:
      'God of Order and Peace, we thank You for this Saturday morning to care for our home, rest from toil, and enjoy family fellowship.',
    petition:
      'Bless our errands, protect our loved ones near and far, and prepare our hearts for Sunday worship.',
    scripture: 'Unless the Lord builds the house, the builders labor in vain. (Psalm 127:1)',
    intercessions: [
      'For cheerful cooperation as we care for our home and errands.',
      'For refreshment of body and spirit after a full week of work.',
      'For health and safety for our extended family and friends.',
    ],
    closingBlessing: 'May the Lord establish the peace and order of our home this day. Amen.',
  },
];

const EVENING_DAILY_THEMES: {
  dayLabel: string;
  focus: string;
  opening: string;
  petition: string;
  scripture: string;
  intercessions: string[];
  closingBlessing: string;
}[] = [
  {
    dayLabel: 'Sunday Evening — Resting in Grace',
    focus: 'Sabbath Thanksgiving & Peace',
    opening:
      'Lord of the Sabbath, as Sunday draws to a quiet close, we thank You for spiritual nourishment, family warmth, and every grace received today.',
    petition:
      'Carry the peace of Your Word into the coming week and guard every threshold of our home through the night.',
    scripture: 'In peace I will lie down and sleep, for You alone, Lord, make me dwell in safety. (Psalm 4:8)',
    intercessions: [
      'In thanksgiving for the graces of this Lord’s Day.',
      'For peaceful rest and readiness for the week beginning tomorrow.',
      'For angelic protection over every room in our home tonight.',
    ],
    closingBlessing: 'May the Lord grant us a quiet night and a peaceful rest. Amen.',
  },
  {
    dayLabel: 'Monday Evening — Surrendering Tomorrow',
    focus: 'Release of Cares & Forgiveness',
    opening:
      'Faithful Father, thank You for guiding us through Monday’s work and returning us safely beneath one roof tonight.',
    petition:
      'Forgive any impatience or hurried words today, quiet our minds from tomorrow’s worries, and grant us deep rest.',
    scripture: 'Cast all your anxiety on Him because He cares for you. (1 Peter 5:7)',
    intercessions: [
      'For pardon for any hurried words or impatience shown today.',
      'For quiet trust that places tomorrow’s plans in God’s hands.',
      'For deep, restorative sleep for children and adults alike.',
    ],
    closingBlessing: 'May God guard our home through the night and renew us by dawn. Amen.',
  },
  {
    dayLabel: 'Tuesday Evening — Trust & Healing',
    focus: 'Reconciliation & Protection',
    opening:
      'Gentle Shepherd, we gather in heart this Tuesday night to offer gratitude for Your protection along every road we traveled.',
    petition:
      'Pour healing balm on tired minds, reconcile any misunderstandings among us, and watch over our sleeping household.',
    scripture: 'He who watches over Israel will neither slumber nor sleep. (Psalm 121:4)',
    intercessions: [
      'For healing of body and spirit for all who felt weary today.',
      'For forgiveness and unity before we close our eyes tonight.',
      'For comfort for the sick, elderly, and lonely in our community.',
    ],
    closingBlessing: 'May the Shepherd of our souls keep faithful watch over our house tonight. Amen.',
  },
  {
    dayLabel: 'Wednesday Evening — Quiet Humility',
    focus: 'Gratitude & Examination of Conscience',
    opening:
      'Gracious God, at the close of this Wednesday we thank You for daily bread, steady companionship, and quiet mercies we might overlook.',
    petition:
      'Cleanse our hearts of pride or frustration, bless those who labor through the night, and keep us faithful until dawn.',
    scripture: 'It is good to proclaim Your love in the morning and Your faithfulness at night. (Psalm 92:1-2)',
    intercessions: [
      'In gratitude for the unseen blessings of this midweek day.',
      'For mercy wherever we fell short in thought, word, or deed.',
      'For safety for night workers, travelers, and emergency responders.',
    ],
    closingBlessing: 'May Our Lady and the holy angels watch over our sleeping family. Amen.',
  },
  {
    dayLabel: 'Thursday Evening — Eucharistic Peace',
    focus: 'Fellowship & Mercy',
    opening:
      'Lord Jesus, on this Thursday evening we thank You for feeding us with Your goodness and sustaining every member of our family.',
    petition:
      'Abide in our home tonight, comfort the lonely or sick in our extended family, and grant us peaceful slumber.',
    scripture: 'Peace I leave with you; My peace I give you. (John 14:27)',
    intercessions: [
      'For gratitude for the meals and fellowship shared today.',
      'For the healing and peace of loved ones far away.',
      'For calm hearts free of fear or restlessness tonight.',
    ],
    closingBlessing: 'May Christ’s peace dwell richly within our home this night. Amen.',
  },
  {
    dayLabel: 'Friday Evening — Mercy at Week’s End',
    focus: 'Pardon & Restoration',
    opening:
      'Merciful Redeemer, as this Friday night settles over our home, we thank You for bringing us safely through another week of labor.',
    petition:
      'Wash away our sins of thought, word, and deed, and renew our strength so we may awake refreshed in Your mercy.',
    scripture: 'The steadfast love of the Lord never ceases; His mercies never come to an end. (Lamentations 3:22)',
    intercessions: [
      'In thanksgiving for bringing us safely through the workweek.',
      'For merciful pardon and cleansing of every fault from this week.',
      'For restful hearts entering the weekend.',
    ],
    closingBlessing: 'May the Lord’s unfailing mercy cover our household tonight. Amen.',
  },
  {
    dayLabel: 'Saturday Evening — Vigil of Gratitude',
    focus: 'Anticipation of the Lord’s Day',
    opening:
      'Eternal Father, on this Saturday night we lay down the cares of the week and prepare our household for the joy of Sunday.',
    petition:
      'Surround our beds with Your holy angels, grant restorative sleep to young and old, and awaken us eager to praise You.',
    scripture: 'The Lord bless you and keep you; the Lord make His face shine on you and give you peace. (Numbers 6:24-26)',
    intercessions: [
      'For hearts prepared with reverence for tomorrow’s Sunday worship.',
      'For peace and safety across our neighborhood through the night.',
      'For joyful family fellowship in the morning.',
    ],
    closingBlessing: 'May the Lord bless and keep our family tonight and forever. Amen.',
  },
];

export const DAILY_MORNING_PRAYERS: DailySpiritualPrayer[] = MORNING_DAILY_THEMES.map(
  (theme, dayIdx) => ({
    id: `prayer-morning-${dayIdx}`,
    assignedDayOfWeek: dayIdx as 0 | 1 | 2 | 3 | 4 | 5 | 6,
    assignedWeekday: WEEKDAY_NAMES[dayIdx],
    title: `Morning Prayer (${theme.dayLabel})`,
    shortLabel: 'Morning Prayer',
    tradition: theme.focus,
    occasion: 'Daily Morning Offering & Traditional Prayers',
    excerpt: `${theme.opening} Includes Our Father, Hail Mary, Glory Be, and O My Jesus.`,
    scriptureVerse: theme.scripture,
    intercessions: theme.intercessions,
    closingBlessing: theme.closingBlessing,
    paragraphs: [
      theme.opening,
      theme.petition,
      `Our Father: ${OUR_FATHER_PRAYER}`,
      `Hail Mary: ${HAIL_MARY_PRAYER}`,
      `Glory Be: ${GLORY_BE_PRAYER}`,
      `O My Jesus: ${O_MY_JESUS_PRAYER}`,
    ],
    reflection: `${theme.dayLabel} — Prayed together each morning with the Our Father, Hail Mary, Glory Be, and Fatima Prayer (O My Jesus).`,
  })
);

export const DAILY_EVENING_PRAYERS: DailySpiritualPrayer[] = EVENING_DAILY_THEMES.map(
  (theme, dayIdx) => ({
    id: `prayer-evening-${dayIdx}`,
    assignedDayOfWeek: dayIdx as 0 | 1 | 2 | 3 | 4 | 5 | 6,
    assignedWeekday: WEEKDAY_NAMES[dayIdx],
    title: `Evening Prayer (${theme.dayLabel})`,
    shortLabel: 'Evening Prayer',
    tradition: theme.focus,
    occasion: 'Daily Night Thanksgiving & Traditional Prayers',
    excerpt: `${theme.opening} Includes Our Father, Hail Mary, Glory Be, and O My Jesus.`,
    scriptureVerse: theme.scripture,
    intercessions: theme.intercessions,
    closingBlessing: theme.closingBlessing,
    paragraphs: [
      theme.opening,
      theme.petition,
      `Our Father: ${OUR_FATHER_PRAYER}`,
      `Hail Mary: ${HAIL_MARY_PRAYER}`,
      `Glory Be: ${GLORY_BE_PRAYER}`,
      `O My Jesus: ${O_MY_JESUS_PRAYER}`,
    ],
    reflection: `${theme.dayLabel} — Prayed together before rest with thanksgiving, the Our Father, Hail Mary, Glory Be, and Fatima Prayer (O My Jesus).`,
  })
);

export function getSpiritualPrayersForDate(date = new Date()): DailySpiritualPrayer[] {
  const dow = date.getDay(); // 0 (Sunday) .. 6 (Saturday)
  const morningIdx = dow % DAILY_MORNING_PRAYERS.length;
  const eveningIdx = dow % DAILY_EVENING_PRAYERS.length;
  return [
    ...WEEKLY_SAINT_PRAYERS,
    DAILY_MORNING_PRAYERS[morningIdx],
    DAILY_EVENING_PRAYERS[eveningIdx],
  ];
}

export const DAILY_SPIRITUAL_PRAYERS: DailySpiritualPrayer[] = getSpiritualPrayersForDate(new Date());

export interface DailySaintEntry {
  name: string;
  feastTitle: string;
  patronage: string;
  biography: string;
}

export interface DailyCatholicReadingEntry {
  liturgicalContext: string;
  firstReadingCitation: string;
  firstReadingText: string;
  psalmCitation: string;
  psalmResponse: string;
  secondReadingCitation: string;
  secondReadingText: string;
  gospelCitation: string;
  gospelText: string;
  familyReflection: string;
  saint: DailySaintEntry;
}

export const CATHOLIC_SAINTS_BY_MONTH_DAY: Record<string, DailySaintEntry> = {
  '01-28': {
    name: 'St. Thomas Aquinas',
    feastTitle: 'Priest & Doctor of the Church',
    patronage: 'Students, schools, and theologians',
    biography:
      'Known as the Angelic Doctor, St. Thomas Aquinas united deep scholarship with humble prayer and devotion to the Eucharist.',
  },
  '03-19': {
    name: 'St. Joseph, Spouse of the Blessed Virgin Mary',
    feastTitle: 'Solemnity · Foster Father of Jesus',
    patronage: 'Fathers, families, workers, and home stewardship',
    biography:
      'St. Joseph guarded the Holy Family with quiet courage, faithful labor, and prompt obedience to God’s word.',
  },
  '04-29': {
    name: 'St. Catherine of Siena',
    feastTitle: 'Virgin & Doctor of the Church',
    patronage: 'Peacemakers and spiritual renewal',
    biography:
      'A tireless servant of the poor and advisor to popes, St. Catherine reminded Christians that love of neighbor proves our love of God.',
  },
  '06-03': {
    name: 'St. Charles Lwanga & Companions',
    feastTitle: 'Martyrs of Uganda · Memorial',
    patronage: 'Ugandan youth, Catholic families, and steadfast faith',
    biography:
      'From Namugongo to the whole Church, St. Charles Lwanga and his twenty-one companions stood firm in purity, courage, and forgiveness.',
  },
  '08-11': {
    name: 'St. Clare of Assisi',
    feastTitle: 'Virgin & Foundress',
    patronage: 'Christian homes, good weather, and clarity of spirit',
    biography:
      'Inspired by St. Francis, St. Clare embraced joyful simplicity and radiated Christ’s peace from prayerful poverty.',
  },
  '10-01': {
    name: 'St. Thérèse of Lisieux',
    feastTitle: 'Virgin & Doctor of the Church',
    patronage: 'Missions and daily "Little Way" charity',
    biography:
      'St. Thérèse taught that holiness flourishes when ordinary household duties are offered with extraordinary love.',
  },
  '11-27': {
    name: 'Our Lady of the Miraculous Medal & St. Virgil of Salzburg',
    feastTitle: 'Marian Devotion & Missionary Bishop',
    patronage: 'Grace in family homes, travelers, and seekers of truth',
    biography:
      'In 1830, the Blessed Virgin appeared to St. Catherine Labouré inviting families to trust in grace and pray: "O Mary, conceived without sin, pray for us who have recourse to thee."',
  },
  '12-26': {
    name: 'St. Stephen, First Martyr',
    feastTitle: 'Deacon & Protomartyr',
    patronage: 'Deacons and charitable service',
    biography:
      'Filled with grace and fortitude, St. Stephen served widows at table and forgave his persecutors with Christ-like mercy.',
  },
};

export const DAILY_CATHOLIC_READINGS: DailyCatholicReadingEntry[] = [
  {
    liturgicalContext: 'Holy Family of Jesus, Mary, and Joseph (Sunday Lectionary)',
    firstReadingCitation: 'Sirach 3:2-6, 12-14 (NABRE)',
    firstReadingText:
      'God sets a father in honor over his children; a mother’s authority he confirms over her sons. Whoever honors his father atones for sins, and preserves himself from them. My son, take care of your father when he is old; grieve him not as long as he lives. Even if his mind fail, be considerate of him; revile him not all the days of his life; kindness to a father will not be forgotten.',
    psalmCitation: 'Psalm 128:1-5',
    psalmResponse: 'Blessed are those who fear the Lord and walk in his ways.',
    secondReadingCitation: 'Colossians 3:12-21 (NABRE)',
    secondReadingText:
      'Put on, as God’s chosen ones, holy and beloved, heartfelt compassion, kindness, humility, gentleness, and patience, bearing with one another and forgiving one another, if one has a grievance against another; as the Lord has forgiven you, so must you also do. And over all these put on love, that is, the bond of perfection. Let the peace of Christ control your hearts.',
    gospelCitation: 'Luke 2:41-52 (NABRE)',
    gospelText:
      'When his parents saw him, they were astonished, and his mother said to him, "Son, why have you done this to us? Your father and I have been looking for you with great anxiety." He went down with them and came to Nazareth, and was obedient to them; and his mother kept all these things in her heart. And Jesus advanced in wisdom and age and favor before God and man.',
    familyReflection:
      'May patience, forgiveness, and mutual respect govern every conversation around our family table today.',
    saint: {
      name: 'St. Charles Lwanga & Companions',
      feastTitle: 'Martyrs of Uganda',
      patronage: 'Catholic families, youth, and steadfast faith',
      biography:
        'Witnesses of courage and fidelity in Uganda who placed Christ above fear and forgave with open hearts.',
    },
  },
  {
    liturgicalContext: 'Trust in God’s Providence (Sunday Lectionary)',
    firstReadingCitation: 'Isaiah 49:14-15 (NABRE)',
    firstReadingText:
      'Zion said, "The Lord has forsaken me; my Lord has forgotten me." Can a mother forget her infant, be without tenderness for the child of her womb? Even should she forget, I will never forget you.',
    psalmCitation: 'Psalm 62:2-3, 6-9',
    psalmResponse: 'Rest in God alone, my soul.',
    secondReadingCitation: 'Philippians 4:4-9 (NABRE)',
    secondReadingText:
      'Rejoice in the Lord always. I shall say it again: rejoice! Your kindness should be known to all. Have no anxiety at all, but in everything, by prayer and petition, with thanksgiving, make your requests known to God. Then the peace of God that surpasses all understanding will guard your hearts and minds in Christ Jesus.',
    gospelCitation: 'Matthew 6:24-34 (NABRE)',
    gospelText:
      'Do not worry about your life, what you will eat or drink, or about your body, what you will wear. Your heavenly Father knows that you need them all. But seek first the kingdom of God and his righteousness, and all these things will be given you besides.',
    familyReflection:
      'Bring every household worry—finances, health, and school—to evening prayer with a thankful spirit.',
    saint: {
      name: 'St. Joseph, Guardian of the Redeemer',
      feastTitle: 'Patron of Christian Homes',
      patronage: 'Fathers, families, and daily work',
      biography:
        'A just and gentle protector who trusted God silently through uncertainty and provided faithfully for Jesus and Mary.',
    },
  },
  {
    liturgicalContext: 'Wisdom & Domestic Church (Sunday Lectionary)',
    firstReadingCitation: 'Proverbs 9:1-6 (NABRE)',
    firstReadingText:
      'Wisdom has built her house, she has set up her seven columns; she has dressed her meat, mixed her wine, yes, she has spread her table. Come, eat of my food, and drink of the wine I have mixed! Forsake foolishness that you may live; advance in the way of understanding.',
    psalmCitation: 'Psalm 34:2-7',
    psalmResponse: 'Taste and see the goodness of the Lord.',
    secondReadingCitation: 'Ephesians 5:15-20 (NABRE)',
    secondReadingText:
      'Watch carefully how you live, not as foolish persons but as wise, making the most of the opportunity, because the days are evil. Therefore, do not continue in ignorance, but try to understand what is the will of the Lord, giving thanks always and for everything in the name of our Lord Jesus Christ to God the Father.',
    gospelCitation: 'John 6:51-58 (NABRE)',
    gospelText:
      'Jesus said to the crowds: "I am the living bread that came down from heaven; whoever eats this bread will live forever; and the bread that I will give is my flesh for the life of the world. Whoever eats my flesh and drinks my blood remains in me and I in him."',
    familyReflection:
      'Let shared meals and daily gratitude remind our home that wisdom and nourishment flow from God.',
    saint: {
      name: 'St. Monica of Hippo',
      feastTitle: 'Mother & Model of Persevering Prayer',
      patronage: 'Mothers, married couples, and family reconciliation',
      biography:
        'Through decades of tearful, patient prayer, St. Monica helped bring her son St. Augustine and her household to faith.',
    },
  },
  {
    liturgicalContext: 'Charity & Christian Unity (Sunday Lectionary)',
    firstReadingCitation: 'Leviticus 19:1-2, 17-18 (NABRE)',
    firstReadingText:
      'The Lord said to Moses, "Speak to the whole Israelite community and tell them: Be holy, for I, the Lord, your God, am holy. You shall not bear hatred for your brother or sister in your heart. Take no revenge and cherish no grudge; love your neighbor as yourself."',
    psalmCitation: 'Psalm 103:1-4, 8, 10, 12-13',
    psalmResponse: 'The Lord is kind and merciful.',
    secondReadingCitation: '1 Corinthians 13:4-13 (NABRE)',
    secondReadingText:
      'Love is patient, love is kind. It is not jealous, it is not pompous, it is not inflated, it is not rude, it does not seek its own interests, it is not quick-tempered, it does not brood over injury. Love never fails. So faith, hope, love remain, these three; but the greatest of these is love.',
    gospelCitation: 'John 15:9-17 (NABRE)',
    gospelText:
      'As the Father loves me, so I also love you. Remain in my love. If you keep my commandments, you will remain in my love. This is my commandment: love one another as I love you. No one has greater love than this, to lay down one’s life for one’s friends.',
    familyReflection:
      'Practice attentive listening and gentle encouragement with every member of our home today.',
    saint: {
      name: 'St. Francis of Assisi',
      feastTitle: 'Deacon & Herald of Peace',
      patronage: 'Families, creation, and peacekeepers',
      biography:
        'St. Francis embraced Gospel simplicity and taught every Christian household to greet neighbors with "Peace and all good."',
    },
  },
  {
    liturgicalContext: 'Faithful Covenant & Humble Service (Sunday Lectionary)',
    firstReadingCitation: 'Joshua 24:1-2a, 15-17, 18b (NABRE)',
    firstReadingText:
      'Joshua gathered together all the tribes of Israel and said to the people: "If it does not please you to serve the Lord, decide today whom you will serve. As for me and my household, we will serve the Lord." The people answered, "Far be it from us to forsake the Lord for the service of other gods."',
    psalmCitation: 'Psalm 16:1-2, 5, 7-11',
    psalmResponse: 'You are my inheritance, O Lord.',
    secondReadingCitation: 'Ephesians 5:21-32 (NABRE)',
    secondReadingText:
      'Be subordinate to one another out of reverence for Christ. Husbands, love your wives, even as Christ loved the church and handed himself over for her to sanctify her, cleansing her by the bath of water with the word, so that she might be holy and without blemish.',
    gospelCitation: 'Mark 10:42-45 (NABRE)',
    gospelText:
      'Jesus summoned them and said to them, "Whoever wishes to be great among you will be your servant; whoever wishes to be first among you will be the slave of all. For the Son of Man did not come to be served but to serve and to give his life as a ransom for many."',
    familyReflection:
      'Dedicate today’s duties—schoolwork, stewardship, chores, and rest—as a shared offering of faith.',
    saint: {
      name: 'St. Teresa of Calcutta',
      feastTitle: 'Religious & Missionary of Charity',
      patronage: 'Works of mercy and family service',
      biography:
        'Mother Teresa reminded families around the world: "Love begins at home—do small things with great love."',
    },
  },
  {
    liturgicalContext: 'Wisdom & House Built on Rock (Sunday Lectionary)',
    firstReadingCitation: 'Deuteronomy 11:18, 26-28, 32 (NABRE)',
    firstReadingText:
      'Take these words of mine into your heart and soul. Bind them at your wrist as a sign, and let them be as a pendant on your forehead. I set before you here, this day, a blessing and a curse: a blessing for obeying the commandments of the Lord, your God.',
    psalmCitation: 'Psalm 31:2-4, 17, 25',
    psalmResponse: 'Lord, be my rock of safety.',
    secondReadingCitation: 'Romans 3:21-25, 28 (NABRE)',
    secondReadingText:
      'Now the righteousness of God has been manifested apart from the law, though testified to by the law and the prophets, the righteousness of God through faith in Jesus Christ for all who believe. For we consider that a person is justified by faith apart from works of the law.',
    gospelCitation: 'Matthew 7:21, 24-27 (NABRE)',
    gospelText:
      'Everyone who listens to these words of mine and acts on them will be like a wise man who built his house on rock. The rain fell, the floods came, and the winds blew and buffeted the house. But it did not collapse; it had been set solidly on rock.',
    familyReflection:
      'Seek God’s wisdom in prayer before making decisions large or small for our family home.',
    saint: {
      name: 'St. Thérèse of Lisieux',
      feastTitle: 'Doctor of the Church · The Little Way',
      patronage: 'Everyday holiness and family humility',
      biography:
        'With childlike confidence, St. Thérèse turned hidden sacrifices and daily kindnesses at home into offerings for the whole world.',
    },
  },
  {
    liturgicalContext: 'Gratitude, Watchfulness & Joy (Sunday Lectionary)',
    firstReadingCitation: 'Isaiah 61:1-2a, 10-11 (NABRE)',
    firstReadingText:
      'I rejoice heartily in the Lord, in my God is the joy of my soul; for he has clothed me with a robe of salvation and wrapped me in a mantle of justice. As the earth brings forth its plants, and a garden makes its growth spring up, so will the Lord God make justice and praise spring up before all the nations.',
    psalmCitation: 'Luke 1:46-50, 53-54',
    psalmResponse: 'My soul rejoices in my God.',
    secondReadingCitation: '1 Thessalonians 5:16-24 (NABRE)',
    secondReadingText:
      'Rejoice always. Pray without ceasing. In all circumstances give thanks, for this is the will of God for you in Christ Jesus. Do not quench the Spirit. Test everything; retain what is good. Refrain from every kind of evil. May the God of peace make you perfectly holy.',
    gospelCitation: 'Luke 1:46-55 (NABRE)',
    gospelText:
      'Mary said: "My soul proclaims the greatness of the Lord; my spirit rejoices in God my Savior, for he has looked with favor on his lowly servant. From this day all generations will call me blessed: the Almighty has done great things for me, and holy is his Name."',
    familyReflection:
      'Give thanks together before meals and name one blessing each family member experienced today.',
    saint: {
      name: 'St. Elizabeth of Hungary',
      feastTitle: 'Princess & Patroness of Charity',
      patronage: 'Hospitality, bakers, and Catholic families',
      biography:
        'A devoted wife and mother who opened her home’s storehouses generously to feed the hungry and care for the sick.',
    },
  },
  {
    liturgicalContext: 'Forgiveness & Mercy (Sunday Lectionary)',
    firstReadingCitation: 'Sirach 27:30—28:7 (NABRE)',
    firstReadingText:
      'Wrath and anger are hateful things, yet the sinner hugs them tight. Forgive your neighbor’s injustice; then when you pray, your own sins will be forgiven. Could anyone nourish anger against another and expect healing from the Lord? Remember your last days, set enmity aside.',
    psalmCitation: 'Psalm 103:1-4, 9-12',
    psalmResponse: 'The Lord is kind and merciful, slow to anger, and rich in compassion.',
    secondReadingCitation: 'Romans 14:7-9 (NABRE)',
    secondReadingText:
      'None of us lives for oneself, and no one dies for oneself. For if we live, we live for the Lord, and if we die, we die for the Lord; so then, whether we live or die, we are the Lord’s. For this is why Christ died and came to life, that he might be Lord of both the dead and the living.',
    gospelCitation: 'Matthew 18:21-35 (NABRE)',
    gospelText:
      'Peter approached Jesus and asked him, "Lord, if my brother sins against me, how often must I forgive? As many as seven times?" Jesus answered, "I say to you, not seven times but seventy-seven times. Should you not have had pity on your fellow servant, as I had pity on you?"',
    familyReflection:
      'Never let the sun set on family hurt—offer a gentle apology or warm word of reconciliation tonight.',
    saint: {
      name: 'St. John Paul II',
      feastTitle: 'Pope of the Family',
      patronage: 'Catholic marriages, youth, and domestic churches',
      biography:
        'Champion of family life who taught tirelessly that "the future of humanity passes by way of the family."',
    },
  },
];

// Preserved alias if external callers import DailyScriptureEntry / DAILY_CATHOLIC_SCRIPTURES
export interface DailyScriptureEntry {
  citation: string;
  liturgicalContext: string;
  verse: string;
  familyReflection: string;
}

export const DAILY_CATHOLIC_SCRIPTURES: DailyScriptureEntry[] = DAILY_CATHOLIC_READINGS.map(
  (r) => ({
    citation: r.gospelCitation,
    liturgicalContext: r.liturgicalContext,
    verse: r.gospelText,
    familyReflection: r.familyReflection,
  })
);

export interface DailyAffirmationEntry {
  focus: string;
  statement: string;
  practice: string;
}

export const DAILY_AFFIRMATIONS: DailyAffirmationEntry[] = [
  {
    focus: 'Stewardship & Calm',
    statement:
      'Our home is a place of peace, thoughtful stewardship, and joyful cooperation.',
    practice: 'Speak gently, handle one responsibility cleanly, and notice one blessing before noon.',
  },
  {
    focus: 'Gratitude & Unity',
    statement:
      'We have everything we need today to care for one another with patience and warmth.',
    practice: 'Share one specific word of appreciation with someone in the family today.',
  },
  {
    focus: 'Clarity & Provision',
    statement:
      'We make wise, unhurried decisions that honor our family values and future stability.',
    practice: 'Focus on progress over perfection in every household task.',
  },
  {
    focus: 'Strength & Grace',
    statement:
      'I bring calm energy, steady focus, and kindness into every room I enter today.',
    practice: 'Take three slow breaths before responding to unexpected schedule changes.',
  },
  {
    focus: 'Abundance & Generosity',
    statement:
      'Our work is purposeful, our resources are guided with wisdom, and our table is welcoming.',
    practice: 'Look for one small way to lighten another family member’s load.',
  },
  {
    focus: 'Resilience & Joy',
    statement:
      'Challenges do not shake our unity; together we solve problems with respect and humor.',
    practice: 'End the evening by naming three good moments from the day.',
  },
];

export interface DailyQuoteEntry {
  quote: string;
  author: string;
  theme: string;
}

export const DAILY_MOTIVATIONAL_QUOTES: DailyQuoteEntry[] = [
  {
    quote:
      'Not all of us can do great things. But we can do small things with great love.',
    author: 'St. Teresa of Calcutta',
    theme: 'Everyday Service',
  },
  {
    quote:
      'A good home must be made, not bought. It grows from daily attention, shared meals, and quiet faithfulness.',
    author: 'Joyce Maynard',
    theme: 'Homemaking',
  },
  {
    quote:
      'Discipline is choosing between what you want now and what you want most.',
    author: 'Abraham Lincoln',
    theme: 'Stewardship',
  },
  {
    quote:
      'Start where you are. Use what you have. Do what you can.',
    author: 'Arthur Ashe',
    theme: 'Action & Courage',
  },
  {
    quote:
      'The secret of getting ahead is getting started—breaking big responsibilities into small, manageable steps.',
    author: 'Mark Twain',
    theme: 'Momentum',
  },
  {
    quote:
      'Peace begins with a smile, and strength begins inside a united family.',
    author: 'St. Teresa of Calcutta',
    theme: 'Family Harmony',
  },
  {
    quote:
      'Do not wait for extraordinary circumstances to do good action; try to use ordinary situations.',
    author: 'Jean Paul Richter',
    theme: 'Presence',
  },
  {
    quote:
      'It is not how much we have, but how much we enjoy and share together, that makes happiness.',
    author: 'Charles Spurgeon',
    theme: 'Contentment',
  },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function makeDateInMonth(year: number, monthIndex: number, day: number): string {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const safeDay = Math.min(Math.max(1, day), daysInMonth);
  return `${year}-${pad2(monthIndex + 1)}-${pad2(safeDay)}`;
}

function addDaysStr(base: Date, offset: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export const ALL_ADMIN_RIGHTS: MemberRights = {
  canManageBills: true,
  canValidateRequests: true,
  canApproveRequests: true,
  canValidateMeals: true,
  canAssignTasks: true,
  canEditCalendar: true,
  canManageLedger: true,
  canEditInventory: true,
};

export function getDefaultMemberRights(
  role: FamilyMember['role'],
  isAdmin = false,
  isMum = false
): MemberRights {
  if (isAdmin || role === 'System Administrator' || role === 'Head of Household') {
    return { ...ALL_ADMIN_RIGHTS };
  }
  if (isMum) {
    return {
      canManageBills: true,
      canValidateRequests: true,
      canApproveRequests: false,
      canValidateMeals: true,
      canAssignTasks: true,
      canEditCalendar: true,
      canManageLedger: true,
      canEditInventory: true,
    };
  }
  if (role === 'Parent') {
    return {
      canManageBills: true,
      canValidateRequests: true,
      canApproveRequests: false,
      canValidateMeals: false,
      canAssignTasks: true,
      canEditCalendar: true,
      canManageLedger: true,
      canEditInventory: true,
    };
  }
  if (role === 'Relative') {
    return {
      canManageBills: false,
      canValidateRequests: false,
      canApproveRequests: false,
      canValidateMeals: false,
      canAssignTasks: true,
      canEditCalendar: true,
      canManageLedger: false,
      canEditInventory: true,
    };
  }
  if (role === 'Household Staff') {
    return {
      canManageBills: false,
      canValidateRequests: false,
      canApproveRequests: false,
      canValidateMeals: false,
      canAssignTasks: true,
      canEditCalendar: false,
      canManageLedger: false,
      canEditInventory: true,
    };
  }
  return {
    canManageBills: false,
    canValidateRequests: false,
    canApproveRequests: false,
    canValidateMeals: false,
    canAssignTasks: false,
    canEditCalendar: true,
    canManageLedger: false,
    canEditInventory: false,
  };
}

export function syncMemberBirthdaysToEvents(
  familyMembers: FamilyMember[],
  existingEvents: FamilyEvent[],
  targetYear = new Date().getFullYear()
): FamilyEvent[] {
  const nonAutoEvents = existingEvents.filter((ev) => !ev.autoBirthdayMemberId);
  const memberAttendees = familyMembers
    .filter(
      (m) =>
        m.role !== 'System Administrator' &&
        m.id !== 'mem-admin' &&
        !m.id.startsWith('mem-admin-')
    )
    .map((m) => m.name);

  const birthdayEvents: FamilyEvent[] = [];
  for (const member of familyMembers) {
    if (
      member.role === 'System Administrator' ||
      member.id === 'mem-admin' ||
      member.id.startsWith('mem-admin-')
    ) {
      continue;
    }
    if (!member.birthday) continue;
    const rawBirthday = member.birthday.trim();
    const fullMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(rawBirthday);
    const shortMatch = !fullMatch ? /^(\d{1,2})[-/](\d{1,2})$/.exec(rawBirthday) : null;
    if (!fullMatch && !shortMatch) continue;

    const birthYear = fullMatch ? fullMatch[1] : String(targetYear);
    const monthNum = Number(fullMatch ? fullMatch[2] : shortMatch![1]);
    const dayNum = Number(fullMatch ? fullMatch[3] : shortMatch![2]);
    if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) continue;

    const mm = String(monthNum).padStart(2, '0');
    const maxDay = new Date(targetYear, monthNum, 0).getDate();
    const safeDay = String(Math.min(dayNum, maxDay)).padStart(2, '0');
    const eventDate = `${targetYear}-${mm}-${safeDay}`;
    const existingAuto = existingEvents.find(
      (ev) => ev.autoBirthdayMemberId === member.id && ev.date === eventDate
    );

    birthdayEvents.push({
      id: existingAuto?.id ?? `evt-bday-${member.id}-${targetYear}`,
      title: `🎂 ${member.name}'s Birthday`,
      date: eventDate,
      time: existingAuto?.time ?? '09:00',
      location: existingAuto?.location ?? 'Basaliza Hub',
      category: 'Celebration',
      attendees: existingAuto?.attendees ?? memberAttendees,
      notes: fullMatch
        ? `Auto-added from Family Directory birthday (${birthYear}-${mm}-${safeDay})`
        : `Auto-added from Family Directory birthday (${mm}-${safeDay})`,
      autoBirthdayMemberId: member.id,
    });
  }

  return [...nonAutoEvents, ...birthdayEvents];
}

export function createSeedState(now = new Date()): HubState {
  const y = now.getFullYear();
  const m = now.getMonth();
  const ym = `${y}-${pad2(m + 1)}`;
  const isoNow = now.toISOString();
  const currentDay = now.getDate();

  const familyMembers: FamilyMember[] = [
    {
      id: 'mem-admin',
      name: 'Innocent Basaliza',
      firstName: 'Innocent',
      surname: 'Basaliza',
      role: 'System Administrator',
      email: 'innocent.basaliza@homemanagementhub.local',
      accountLabel: 'sysadmin',
      isAdmin: true,
      rights: getDefaultMemberRights('System Administrator', true, false),
      notificationPrefs: createDefaultNotificationPrefs(),
      mustChangePin: true,
      createdAt: isoNow,
    },
    {
      id: 'mem-1',
      name: 'Head of Household',
      firstName: 'Head of',
      surname: 'Household',
      role: 'Head of Household',
      email: 'head@familyhub.local',
      phone: '+256 772 410 820',
      birthday: '1986-04-14',
      dietaryNotes: 'Head of Household',
      isAdmin: true,
      accountLabel: 'Household Admin',
      rights: getDefaultMemberRights('Head of Household', true, false),
      notificationPrefs: createDefaultNotificationPrefs(),
      createdAt: isoNow,
    },
    {
      id: 'mem-2',
      name: 'Grace Okello',
      firstName: 'Grace',
      surname: 'Okello',
      role: 'Parent',
      email: 'mum@familyhub.local',
      phone: '+256 701 329 514',
      birthday: '1989-09-22',
      dietaryNotes: 'Low sugar',
      accountLabel: "Mum's Account",
      rights: getDefaultMemberRights('Parent', false, true),
      notificationPrefs: createDefaultNotificationPrefs(),
      createdAt: isoNow,
    },
    {
      id: 'mem-3',
      name: 'Daniel Okello',
      firstName: 'Daniel',
      surname: 'Okello',
      role: 'Relative',
      email: 'daniel@familyhub.local',
      phone: '+256 782 119 405',
      birthday: '1998-01-19',
      dietaryNotes: 'No restrictions',
      rights: getDefaultMemberRights('Relative', false),
      notificationPrefs: createDefaultNotificationPrefs(),
      createdAt: isoNow,
    },
    {
      id: 'mem-4',
      name: 'Maya Okello',
      firstName: 'Maya',
      surname: 'Okello',
      role: 'Child',
      email: 'maya@familyhub.local',
      phone: '—',
      birthday: '2014-07-03',
      dietaryNotes: 'Peanut sensitivity',
      rights: getDefaultMemberRights('Child', false),
      notificationPrefs: createDefaultNotificationPrefs(),
      createdAt: isoNow,
    },
  ];

  const recurringRules: RecurringBillRule[] = [
    {
      id: 'rec-rent',
      category: 'Rent',
      title: 'Monthly Residence Rent',
      amount: 1500000,
      frequency: 'Monthly',
      dueDay: 1,
      autoGenerate: true,
      providerAccount: 'Landlord Escrow',
      requestedBy: 'Head of Household',
      lastGeneratedCycle: ym,
      createdAt: isoNow,
    },
    {
      id: 'rec-uedcl',
      category: 'Electricity(UEDCL)',
      title: 'UEDCL Yaka Prepaid Top-up',
      amount: 195000,
      frequency: 'Monthly',
      dueDay: 5,
      autoGenerate: true,
      providerAccount: 'Meter #0428-9914',
      requestedBy: 'Head of Household',
      lastGeneratedCycle: ym,
      createdAt: isoNow,
    },
    {
      id: 'rec-nwsc',
      category: 'Water(NWSC)',
      title: 'NWSC Monthly Water Bill',
      amount: 82000,
      frequency: 'Monthly',
      dueDay: 10,
      autoGenerate: true,
      providerAccount: 'NWSC #310482',
      requestedBy: 'Grace Okello',
      lastGeneratedCycle: ym,
      createdAt: isoNow,
    },
    {
      id: 'rec-internet',
      category: 'Home Internet',
      title: 'Home Fiber Unlimited Plan',
      amount: 150000,
      frequency: 'Monthly',
      dueDay: 15,
      autoGenerate: true,
      providerAccount: 'Fiber Home Router',
      requestedBy: 'Head of Household',
      lastGeneratedCycle: ym,
      createdAt: isoNow,
    },
    {
      id: 'rec-tv',
      category: 'Television Subscription',
      title: 'Family TV Bouquet',
      amount: 95000,
      frequency: 'Monthly',
      dueDay: 18,
      autoGenerate: true,
      providerAccount: 'Decoder #771204',
      requestedBy: 'Grace Okello',
      lastGeneratedCycle: ym,
      createdAt: isoNow,
    },
    {
      id: 'rec-garbage',
      category: 'Garbage Collection',
      title: 'Municipal Waste Pickup',
      amount: 30000,
      frequency: 'Monthly',
      dueDay: 22,
      autoGenerate: true,
      providerAccount: 'Municipal Collector',
      requestedBy: 'Daniel Okello',
      lastGeneratedCycle: ym,
      createdAt: isoNow,
    },
    {
      id: 'rec-security',
      category: 'Security',
      title: 'Estate Night Guard & Alarm',
      amount: 120000,
      frequency: 'Monthly',
      dueDay: 28,
      autoGenerate: true,
      providerAccount: 'Neighborhood Watch',
      requestedBy: 'Head of Household',
      lastGeneratedCycle: ym,
      createdAt: isoNow,
    },
    {
      id: 'rec-school-fees',
      category: 'School fees',
      title: 'Termly School Tuition & Development Fees',
      amount: 1800000,
      frequency: 'Termly',
      dueDay: 5,
      autoGenerate: true,
      providerAccount: 'School Bursar Account',
      requestedBy: 'Head of Household',
      lastGeneratedCycle: ym,
      createdAt: isoNow,
    },
  ];

  const currentMonthBills: BillEntry[] = recurringRules.map((rule) => {
    const dueDate = makeDateInMonth(y, m, rule.dueDay);
    const isPaid =
      rule.dueDay <= Math.max(12, currentDay - 2) &&
      rule.category !== 'Water(NWSC)' &&
      rule.category !== 'School fees';

    return {
      id: `bill-${rule.id}-${ym}`,
      category: rule.category,
      title: rule.title,
      dueDate,
      amountDue: rule.amount,
      amountPaid: isPaid ? rule.amount : 0,
      status: isPaid ? 'Paid' : 'Pending',
      paidDate: isPaid ? dueDate : undefined,
      reference: isPaid ? `TXN-${ym.replace('-', '')}-${rule.dueDay}` : undefined,
      requestedBy: rule.requestedBy ?? 'Head of Household',
      closedOut: false,
      recurringRuleId: rule.id,
      cycleKey: `${rule.id}_${ym}`,
      createdAt: isoNow,
    };
  });

  const historicalBills: BillEntry[] = [];
  for (let offset = 1; offset <= 4; offset++) {
    const histDate = new Date(y, m - offset, 1);
    const hy = histDate.getFullYear();
    const hm = histDate.getMonth();
    const hym = `${hy}-${pad2(hm + 1)}`;

    for (const rule of recurringRules) {
      if (rule.frequency === 'Termly' && offset % 4 !== 0) continue;
      let amt = rule.amount;
      if (rule.category === 'Electricity(UEDCL)') {
        amt = offset === 1 ? 172000 : offset === 2 ? 185000 : 168000;
      } else if (rule.category === 'Water(NWSC)') {
        amt = offset === 1 ? 91000 : offset === 2 ? 78000 : 74000;
      } else if (rule.category === 'Home Internet') {
        amt = offset === 1 ? 140000 : 150000;
      } else if (rule.category === 'Garbage Collection') {
        amt = offset === 1 ? 25000 : 30000;
      }

      const dueDate = makeDateInMonth(hy, hm, rule.dueDay);
      historicalBills.push({
        id: `bill-${rule.id}-${hym}`,
        category: rule.category,
        title: rule.title,
        dueDate,
        amountDue: amt,
        amountPaid: amt,
        status: 'Paid',
        paidDate: dueDate,
        reference: `TXN-${hym.replace('-', '')}-${rule.dueDay}`,
        requestedBy: rule.requestedBy ?? 'Head of Household',
        closedOut: false,
        recurringRuleId: rule.id,
        cycleKey: `${rule.id}_${hym}`,
        createdAt: isoNow,
      });
    }
  }

  const expenses: ExpenseEntry[] = [
    {
      id: 'exp-1',
      category: 'Kitchen',
      description: 'Weekly Market Fresh Produce & Matooke',
      date: makeDateInMonth(y, m, Math.min(currentDay, 4)),
      amount: 145000,
      notes: 'Market stock-up',
      createdAt: isoNow,
    },
    {
      id: 'exp-2',
      category: 'Household',
      description: 'Cleaning Supplies & Laundry Detergents',
      date: makeDateInMonth(y, m, Math.min(currentDay, 11)),
      amount: 82000,
      notes: 'Supermarket bulk restock',
      createdAt: isoNow,
    },
    {
      id: 'exp-3',
      category: 'Personal',
      description: 'Family Airtime & Data Bundles',
      date: makeDateInMonth(y, m, Math.min(currentDay, 16)),
      amount: 60000,
      createdAt: isoNow,
    },
    ...[-1, -2, -3, -4].flatMap((delta, idx) => {
      const hd = new Date(y, m + delta, 1);
      const hy = hd.getFullYear();
      const hm = hd.getMonth();
      return [
        {
          id: `exp-h-${idx}-a`,
          category: 'Kitchen' as const,
          description: 'Monthly Kitchen Groceries & Staples',
          date: makeDateInMonth(hy, hm, 8),
          amount: 320000 + idx * 25000,
          createdAt: isoNow,
        },
        {
          id: `exp-h-${idx}-b`,
          category: 'School' as const,
          description: 'Stationery & Transport Allowances',
          date: makeDateInMonth(hy, hm, 19),
          amount: 140000 + (idx % 2) * 45000,
          createdAt: isoNow,
        },
      ];
    }),
  ];

  const requests: HouseholdRequest[] = [
    {
      id: 'req-1',
      category: 'Kitchen',
      item: 'LPG Cylinder & Regulator',
      quantity: '1 refill (12 kg)',
      unitCost: 115000,
      estimatedCost: 115000,
      priority: 'Urgent',
      status: 'Validated',
      requestedBy: 'Daniel Okello',
      validatedBy: 'Grace Okello',
      validatedAt: isoNow,
      notes: 'Reserve cylinder running low for evening meals.',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'req-2',
      category: 'Kitchen',
      item: 'Matooke',
      quantity: '2 bunches',
      unitCost: 25000,
      estimatedCost: 50000,
      priority: 'Normal',
      status: 'Approved',
      requestedBy: 'Grace Okello',
      validatedBy: 'Grace Okello',
      approvedBy: 'Head of Household',
      approvedAt: isoNow,
      notes: 'Weekly market restock.',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'req-3',
      category: 'Bathroom',
      item: 'Toilet Paper',
      quantity: '1 bale (40 rolls)',
      unitCost: 48000,
      estimatedCost: 48000,
      priority: 'Normal',
      status: 'Purchased',
      requestedBy: 'Daniel Okello',
      validatedBy: 'Grace Okello',
      approvedBy: 'Head of Household',
      purchasedBy: 'Head of Household',
      purchasedAt: isoNow,
      notes: 'Stored in hallway linen shelf.',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'req-4',
      category: 'School',
      item: 'Exercise Books',
      quantity: '12 books (96 pages)',
      unitCost: 3000,
      estimatedCost: 36000,
      priority: 'Urgent',
      status: 'Needed',
      requestedBy: 'Maya Okello',
      notes: 'Ruled A4 books for new term.',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'req-5',
      category: 'Household',
      item: 'Laundry Detergents',
      quantity: '5 kg pack',
      unitCost: 7600,
      estimatedCost: 38000,
      priority: 'Normal',
      status: 'Approved',
      requestedBy: 'Grace Okello',
      validatedBy: 'Grace Okello',
      approvedBy: 'Head of Household',
      notes: 'Main laundry supply.',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: 'req-6',
      category: 'Living Room',
      item: 'Voltage Stabilizers',
      quantity: '1 unit',
      unitCost: 145000,
      estimatedCost: 145000,
      priority: 'Low',
      status: 'Needed',
      requestedBy: 'Daniel Okello',
      notes: 'Surge protection for Smart TV and Soundbar.',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
  ];

  const messages: MailboxMessage[] = [
    {
      id: 'msg-1',
      fromMemberId: 'mem-2',
      fromName: 'Grace Okello',
      toMemberId: 'mem-1',
      toName: 'Head of Household',
      subject: 'NWSC Water Invoice Ready for Settlement',
      body: 'Hi! Just a heads up that the NWSC invoice arrived at UGX 82,000 and is ready for settlement under Bills & Utilities.',
      tag: 'Utility Notice',
      read: false,
      starred: true,
      sentAt: addDaysStr(now, 0) + 'T09:15:00',
    },
    {
      id: 'msg-2',
      fromMemberId: 'mem-4',
      fromName: 'Maya Okello',
      toMemberId: 'all',
      toName: 'All Household',
      subject: 'Science Fair Supplies Needed This Week',
      body: 'We need 12 ruled exercise books, drawing paper, and a glue stick for the Friday project check-in.',
      tag: 'School',
      read: false,
      starred: false,
      sentAt: addDaysStr(now, -1) + 'T16:40:00',
    },
    {
      id: 'msg-3',
      fromMemberId: 'mem-3',
      fromName: 'Daniel Okello',
      toMemberId: 'mem-1',
      toName: 'Head of Household',
      subject: 'Gate Lock & Security Check Completed',
      body: 'Checked the exterior security light and main padlock spare keys. Everything is working properly.',
      tag: 'Family',
      read: true,
      starred: false,
      sentAt: addDaysStr(now, -3) + 'T11:20:00',
    },
  ];

  const meals: MealPlanEntry[] = [
    {
      id: 'meal-1',
      date: addDaysStr(now, 0),
      slot: 'Breakfast',
      dishName: 'Millet porridge, Boiled eggs, African tea & Mangoes',
      cookName: 'Grace Okello',
      ingredients: ['Millet porridge', 'Boiled eggs', 'African tea', 'Mangoes'],
      selections: {
        Food: ['Millet porridge'],
        'Beverages & Drinks': ['African tea'],
        Fruits: ['Mangoes'],
        Snacks: ['Boiled eggs'],
      },
      validated: true,
      validatedBy: 'Grace Okello',
      validatedAt: isoNow,
    },
    {
      id: 'meal-2',
      date: addDaysStr(now, 0),
      slot: 'Dinner',
      dishName: 'Matooke, Groundnut paste & Sukuma wiki',
      cookName: 'Grace Okello',
      ingredients: ['Matooke', 'Groundnut paste', 'Sukuma wiki', 'Tomatoes', 'Onions'],
      selections: {
        Food: ['Matooke'],
        Sauce: ['Groundnut paste'],
        'Vegetables & Local Greens': ['Sukuma wiki', 'Tomatoes', 'Onions'],
      },
      validated: true,
      validatedBy: 'Grace Okello',
      validatedAt: isoNow,
    },
    {
      id: 'meal-3',
      date: addDaysStr(now, 1),
      slot: 'Dinner',
      dishName: 'Rice, Chicken, Cabbage & Passion fruit juice',
      cookName: 'Head of Household',
      ingredients: ['Rice', 'Chicken', 'Cabbage', 'Passion fruit juice'],
      selections: {
        Food: ['Rice'],
        Sauce: ['Chicken'],
        'Vegetables & Local Greens': ['Cabbage'],
        'Beverages & Drinks': ['Passion fruit juice'],
      },
      validated: false,
    },
    {
      id: 'meal-4',
      date: addDaysStr(now, 2),
      slot: 'Dinner',
      dishName: 'Posho, Beans & Spinach with Sweet bananas / Bogoya',
      cookName: 'Daniel Okello',
      ingredients: ['Posho', 'Beans', 'Spinach', 'Sweet bananas / Bogoya'],
      selections: {
        Food: ['Posho'],
        Sauce: ['Beans'],
        'Vegetables & Local Greens': ['Spinach'],
        Fruits: ['Sweet bananas / Bogoya'],
      },
      validated: false,
    },
  ];

  const tasks: HouseholdTask[] = [
    {
      id: 'task-1',
      title: 'Refill 12kg Kitchen LPG Cylinder',
      category: 'Kitchen',
      assignedTo: 'Head of Household',
      dueDate: addDaysStr(now, 1),
      recurrence: 'Monthly',
      priority: 'High',
      status: 'To Do',
      notes: 'Inspect regulator seal after refill.',
      createdAt: isoNow,
    },
    {
      id: 'task-2',
      title: 'Settle Monthly NWSC Water Invoice',
      category: 'Errands',
      assignedTo: 'Grace Okello',
      dueDate: addDaysStr(now, 2),
      recurrence: 'Monthly',
      priority: 'Medium',
      status: 'In Progress',
      createdAt: isoNow,
    },
    {
      id: 'task-3',
      title: 'Clean Water Purifier & Storage Jerrycans',
      category: 'Cleaning',
      assignedTo: 'Daniel Okello',
      dueDate: addDaysStr(now, 3),
      recurrence: 'Weekly',
      priority: 'Medium',
      status: 'To Do',
      createdAt: isoNow,
    },
    {
      id: 'task-4',
      title: 'Label Maya School Exercise Books & Bag',
      category: 'School',
      assignedTo: 'Maya Okello',
      dueDate: addDaysStr(now, 0),
      recurrence: 'Once',
      priority: 'Low',
      status: 'Done',
      createdAt: isoNow,
    },
  ];

  const events: FamilyEvent[] = [
    {
      id: 'evt-1',
      title: 'School Parent-Teacher Review',
      date: addDaysStr(now, 2),
      time: '10:00',
      location: 'Local Junior Academy',
      category: 'School',
      attendees: ['Head of Household', 'Grace Okello', 'Maya Okello'],
      notes: 'Bring term assessment folder.',
    },
    {
      id: 'evt-2',
      title: 'Plumber Inspection & Bathroom Tap Servicing',
      date: addDaysStr(now, 4),
      time: '14:30',
      location: 'Basaliza Hub',
      category: 'Maintenance',
      attendees: ['Daniel Okello'],
    },
    {
      id: 'evt-3',
      title: 'Family Sunday Lunch & Monthly Budget Check-in',
      date: addDaysStr(now, 6),
      time: '13:00',
      location: 'Home Dining Room',
      category: 'Family',
      attendees: ['Head of Household', 'Grace Okello', 'Daniel Okello', 'Maya Okello'],
    },
  ];

  const ledgerAccounts: LedgerAccount[] = [
    {
      id: 'acc-1',
      name: 'Household Mobile Money (MTN)',
      type: 'Mobile Money',
      institution: 'MTN MoMo',
      openingBalance: 1450000,
      notes: 'Primary UEDCL & NWSC utility payment wallet',
    },
    {
      id: 'acc-2',
      name: 'Family Joint Bank Account',
      type: 'Bank Account',
      institution: 'Stanbic Bank',
      openingBalance: 4200000,
      notes: 'Rent and monthly household transfers',
    },
    {
      id: 'acc-3',
      name: 'Kitchen & Market Cash Box',
      type: 'Cash Wallet',
      institution: 'On-hand Cash',
      openingBalance: 320000,
    },
    {
      id: 'acc-4',
      name: 'Emergency Reserve Fund',
      type: 'Savings',
      institution: 'SACCO / Treasury',
      openingBalance: 6500000,
    },
  ];

  const ledgerTransactions: LedgerTransaction[] = [
    {
      id: 'ltx-1',
      accountId: 'acc-2',
      date: makeDateInMonth(y, m, 1),
      type: 'Expense',
      category: 'Rent',
      description: 'Monthly Residence Rent Transfer',
      amount: 1500000,
      reference: 'STN-RENT-01',
    },
    {
      id: 'ltx-2',
      accountId: 'acc-1',
      date: makeDateInMonth(y, m, 5),
      type: 'Expense',
      category: 'Electricity(UEDCL)',
      description: 'UEDCL Yaka Prepaid Token',
      amount: 195000,
      reference: 'MOMO-YAKA-05',
    },
    {
      id: 'ltx-3',
      accountId: 'acc-2',
      date: makeDateInMonth(y, m, 2),
      type: 'Income',
      category: 'Household Pool',
      description: 'Monthly Family Contribution Deposit',
      amount: 2400000,
      reference: 'DEP-FAM-02',
    },
    {
      id: 'ltx-4',
      accountId: 'acc-3',
      date: makeDateInMonth(y, m, Math.min(currentDay, 4)),
      type: 'Expense',
      category: 'Kitchen',
      description: 'Weekly Market Groceries',
      amount: 145000,
    },
  ];

  const categoryBudgets: CategoryBudget[] = [
    { category: 'Bills & Utilities', monthlyLimit: 2200000 },
    { category: 'Kitchen', monthlyLimit: 450000 },
    { category: 'Household', monthlyLimit: 180000 },
    { category: 'School', monthlyLimit: 200000 },
    { category: 'Personal', monthlyLimit: 120000 },
  ];

  const shoppingList: ShoppingItem[] = [
    {
      id: 'shop-1',
      name: 'Matooke',
      category: 'Kitchen',
      quantity: '2 bunches',
      estimatedPrice: 50000,
      checked: false,
      addedFrom: 'Approved by Head of Household',
      sourceRequestId: 'req-2',
    },
    {
      id: 'shop-req-5',
      name: 'Laundry Detergents',
      category: 'Household',
      quantity: '5 kg pack',
      estimatedPrice: 38000,
      checked: false,
      addedFrom: 'Approved by Head of Household',
      sourceRequestId: 'req-5',
    },
    {
      id: 'shop-2',
      name: 'Cooking Oil',
      category: 'Kitchen',
      quantity: '3 litres',
      estimatedPrice: 28000,
      checked: false,
      addedFrom: 'Low Stock Alert',
    },
    {
      id: 'shop-3',
      name: 'Exercise Books',
      category: 'School',
      quantity: '12 books',
      estimatedPrice: 36000,
      checked: true,
      addedFrom: 'Household Requests',
    },
  ];

  const makeUsageHistory = (
    idPrefix: string,
    eventsList: { daysAgo: number; delta: number; qtyAfter: number; note?: string }[]
  ) =>
    eventsList.map((ev, idx) => ({
      id: `${idPrefix}-u-${idx + 1}`,
      date: addDaysStr(now, -ev.daysAgo),
      delta: ev.delta,
      quantityAfter: ev.qtyAfter,
      type: ev.delta < 0 ? ('consumption' as const) : ('restock' as const),
      note: ev.note,
    }));

  const inventory: InventoryItem[] = [
    {
      id: 'inv-1',
      name: 'Rice',
      category: 'Kitchen',
      quantity: 12,
      minThreshold: 5,
      lowStockEmailAlert: true,
      unit: 'kg',
      location: 'Pantry Shelf A',
      updatedAt: isoNow,
      usageHistory: makeUsageHistory('inv1', [
        { daysAgo: 21, delta: 20, qtyAfter: 25, note: 'Monthly market sack restock' },
        { daysAgo: 19, delta: -2, qtyAfter: 23, note: 'Family dinner prep' },
        { daysAgo: 16, delta: -2, qtyAfter: 21, note: 'Midweek meals' },
        { daysAgo: 14, delta: -2, qtyAfter: 19, note: 'Sunday gathering lunch' },
        { daysAgo: 11, delta: -1, qtyAfter: 18, note: 'Dinner cooking' },
        { daysAgo: 8, delta: -2, qtyAfter: 16, note: 'Weekend family meals' },
        { daysAgo: 5, delta: -2, qtyAfter: 14, note: 'Weekday lunches' },
        { daysAgo: 2, delta: -2, qtyAfter: 12, note: 'Recent kitchen draw' },
      ]),
    },
    {
      id: 'inv-2',
      name: 'Cooking Oil',
      category: 'Kitchen',
      quantity: 1,
      minThreshold: 2,
      lowStockEmailAlert: true,
      unit: 'litres',
      location: 'Pantry Shelf B',
      updatedAt: isoNow,
      usageHistory: makeUsageHistory('inv2', [
        { daysAgo: 20, delta: 5, qtyAfter: 6, note: '5L jerrycan opened' },
        { daysAgo: 17, delta: -1, qtyAfter: 5 },
        { daysAgo: 13, delta: -1, qtyAfter: 4 },
        { daysAgo: 9, delta: -1, qtyAfter: 3 },
        { daysAgo: 5, delta: -1, qtyAfter: 2 },
        { daysAgo: 1, delta: -1, qtyAfter: 1, note: 'Running low' },
      ]),
    },
    {
      id: 'inv-3',
      name: 'Toilet Paper',
      category: 'Bathroom',
      quantity: 28,
      minThreshold: 10,
      lowStockEmailAlert: true,
      unit: 'rolls',
      location: 'Hallway Linen Closet',
      updatedAt: isoNow,
      usageHistory: makeUsageHistory('inv3', [
        { daysAgo: 21, delta: 40, qtyAfter: 45, note: 'Bale restock' },
        { daysAgo: 18, delta: -3, qtyAfter: 42 },
        { daysAgo: 14, delta: -4, qtyAfter: 38 },
        { daysAgo: 10, delta: -3, qtyAfter: 35 },
        { daysAgo: 6, delta: -4, qtyAfter: 31 },
        { daysAgo: 2, delta: -3, qtyAfter: 28 },
      ]),
    },
    {
      id: 'inv-4',
      name: 'Laundry Detergents',
      category: 'Household',
      quantity: 1,
      minThreshold: 2,
      lowStockEmailAlert: true,
      unit: 'packs (5kg)',
      location: 'Utility Room',
      updatedAt: isoNow,
      usageHistory: makeUsageHistory('inv4', [
        { daysAgo: 22, delta: 3, qtyAfter: 4, note: 'Bulk laundry purchase' },
        { daysAgo: 15, delta: -1, qtyAfter: 3 },
        { daysAgo: 8, delta: -1, qtyAfter: 2 },
        { daysAgo: 2, delta: -1, qtyAfter: 1, note: 'Weekend laundry' },
      ]),
    },
    {
      id: 'inv-5',
      name: 'Sugar',
      category: 'Kitchen',
      quantity: 4,
      minThreshold: 2,
      lowStockEmailAlert: true,
      unit: 'kg',
      location: 'Pantry Jar',
      updatedAt: isoNow,
      usageHistory: makeUsageHistory('inv5', [
        { daysAgo: 18, delta: 5, qtyAfter: 8, note: 'Pantry restock' },
        { daysAgo: 14, delta: -1, qtyAfter: 7 },
        { daysAgo: 10, delta: -1, qtyAfter: 6 },
        { daysAgo: 6, delta: -1, qtyAfter: 5 },
        { daysAgo: 2, delta: -1, qtyAfter: 4 },
      ]),
    },
  ];

  const announcements: FamilyAnnouncement[] = [
    {
      id: 'ann-1',
      title: 'Sunday Family Gathering & Dinner at 1:00 PM',
      message:
        'Everyone is requested to be home by 12:30 PM this Sunday for our Sunday family meal and weekly schedule review.',
      author: 'Head of Household',
      pinned: true,
      createdAt: isoNow,
    },
    {
      id: 'ann-2',
      title: 'Evening Gate & Solar Security Check',
      message:
        'Please double-check that the front padlock and utility room switch are secured by 9:30 PM each evening.',
      author: 'Grace Okello',
      pinned: false,
      createdAt: addDaysStr(now, -1) + 'T18:30:00',
    },
    {
      id: 'ann-3',
      title: 'School Term Stationery Preparation',
      message:
        'Maya’s science project supplies and extra ruled exercise books are listed under Household Requests for this week’s market trip.',
      author: 'Daniel Okello',
      pinned: false,
      createdAt: addDaysStr(now, -2) + 'T10:00:00',
    },
  ];

  const socialPosts: SocialPost[] = [];

  const notifications: MemberNotification[] = [
    {
      id: 'notif-seed-1',
      title: 'Notifications Active for All Family Members',
      message:
        'Real-time alerts are active for all household members across announcements, bills, requests, tasks, meals, calendar events, and mailbox.',
      category: 'announcement',
      targetTab: 'overview',
      recipientMemberIds: 'all',
      readByMemberIds: [],
      actorName: 'Head of Household',
      createdAt: isoNow,
    },
    {
      id: 'notif-seed-2',
      title: 'NWSC Monthly Water Bill Pending',
      message:
        'Water(NWSC) invoice is awaiting settlement. Open Bills & Utilities to record payment and attach proof.',
      category: 'bill',
      targetTab: 'bills',
      recipientMemberIds: 'all',
      readByMemberIds: [],
      createdAt: isoNow,
    },
    {
      id: 'notif-seed-3',
      title: 'Household Requests Awaiting Review',
      message:
        'Items are queued for Mum validation and Dad approval. Approved requests automatically sync to the Household Shopping List.',
      category: 'request',
      targetTab: 'requests',
      recipientMemberIds: 'all',
      readByMemberIds: [],
      createdAt: isoNow,
    },
  ];

  const prayerRequests: PrayerRequest[] = [
    {
      id: `pray-daily-${now.toISOString().slice(0, 10)}`,
      authorId: 'system-daily',
      authorName: 'Daily Family Altar',
      intention: 'Grant our family peace, harmony, and steadfast love in Christ today.',
      category: 'Family Peace',
      prayedByMemberIds: [],
      createdAt: now.toISOString(),
    },
  ];

  const saccoDeposits: SaccoDepositEntry[] = [
    {
      id: 'sac-dep-1',
      memberId: 'mem-1',
      memberName: 'Head of Household',
      amount: 50000,
      date: addDaysStr(now, -14),
      weekNumber: 48,
      tierLabel: 'Tier 6: UGX 50,000 (Diamond)',
      paymentMethod: 'Mobile Money',
      reference: 'MM261203A',
      proofs: [
        {
          id: 'pop-1',
          fileName: 'MTN_MM_Receipt_Week48.png',
          mimeType: 'image/png',
          dataUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150" viewBox="0 0 300 150"><rect width="300" height="150" fill="%23f0fdf4"/><text x="20" y="40" font-family="sans-serif" font-weight="bold" fill="%23166534">MTN Mobile Money Receipt</text><text x="20" y="70" font-family="sans-serif" font-size="12" fill="%2315803d">Txn: MM261203A</text><text x="20" y="95" font-family="sans-serif" font-size="12" fill="%2315803d">Paid: UGX 50,000 to Sacco Pool</text><text x="20" y="120" font-family="sans-serif" font-size="11" fill="%2316a34a">Status: Confirmed Success</text></svg>',
          uploadedBy: 'Head of Household',
          uploadedAt: addDaysStr(now, -14) + 'T08:30:00',
          note: 'Week 48 Diamond Saver deposit verification',
        },
      ],
      notes: 'Weekly Tier 6 contribution with POP attached',
      status: 'Approved',
      verifiedBy: 'Grace Okello (Sacco Treasurer)',
      createdAt: addDaysStr(now, -14) + 'T08:30:00',
    },
    {
      id: 'sac-dep-2',
      memberId: 'mem-2',
      memberName: 'Grace Okello',
      amount: 40000,
      date: addDaysStr(now, -7),
      weekNumber: 49,
      tierLabel: 'Tier 5: UGX 40,000 (Platinum)',
      paymentMethod: 'Bank Transfer',
      reference: 'TXN998124',
      proofs: [
        {
          id: 'pop-2',
          fileName: 'Bank_Transfer_Slip_Week49.png',
          mimeType: 'image/png',
          dataUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150" viewBox="0 0 300 150"><rect width="300" height="150" fill="%23eff6ff"/><text x="20" y="40" font-family="sans-serif" font-weight="bold" fill="%231e40af">Bank Transfer Slip</text><text x="20" y="70" font-family="sans-serif" font-size="12" fill="%231d4ed8">Ref: TXN998124</text><text x="20" y="95" font-family="sans-serif" font-size="12" fill="%231d4ed8">Paid: UGX 40,000 to Sacco</text><text x="20" y="120" font-family="sans-serif" font-size="11" fill="%232563eb">Status: Cleared</text></svg>',
          uploadedBy: 'Grace Okello',
          uploadedAt: addDaysStr(now, -7) + 'T10:15:00',
          note: 'Week 49 Platinum deposit slip',
        },
      ],
      notes: 'Weekly savings contribution with POP attached',
      status: 'Approved',
      verifiedBy: 'Head of Household (Sacco Chairman)',
      createdAt: addDaysStr(now, -7) + 'T10:15:00',
    },
    {
      id: 'sac-dep-3',
      memberId: 'mem-3',
      memberName: 'Daniel Okello',
      amount: 20000,
      date: addDaysStr(now, -2),
      weekNumber: 50,
      tierLabel: 'Tier 3: UGX 20,000 (Silver)',
      paymentMethod: 'Mobile Money',
      reference: 'MM261210B',
      proofs: [
        {
          id: 'pop-3',
          fileName: 'Airtel_Money_Week50.png',
          mimeType: 'image/png',
          dataUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150" viewBox="0 0 300 150"><rect width="300" height="150" fill="%23fff1f2"/><text x="20" y="40" font-family="sans-serif" font-weight="bold" fill="%239f1239">Airtel Money POP</text><text x="20" y="70" font-family="sans-serif" font-size="12" fill="%23be123c">ID: MM261210B</text><text x="20" y="95" font-family="sans-serif" font-size="12" fill="%23be123c">Amount: UGX 20,000</text><text x="20" y="120" font-family="sans-serif" font-size="11" fill="%23e11d48">Status: Success</text></svg>',
          uploadedBy: 'Daniel Okello',
          uploadedAt: addDaysStr(now, -2) + 'T14:20:00',
          note: 'Week 50 Silver Saver proof',
        },
      ],
      notes: 'Weekly savings deposit with POP attached',
      status: 'Approved',
      verifiedBy: 'Grace Okello (Sacco Treasurer)',
      createdAt: addDaysStr(now, -2) + 'T14:20:00',
    },
  ];

  const saccoGoals: SaccoSavingsGoal[] = [
    {
      id: 'sac-goal-1',
      title: 'Solar Power Inverter & Battery',
      targetAmount: 1800000,
      currentAmount: 650000,
      deadline: addDaysStr(now, 45),
      description: 'Reliable backup power for family study and home office.',
      createdBy: 'Head of Household',
      createdAt: isoNow,
    },
    {
      id: 'sac-goal-2',
      title: 'Emergency Medical Reserve Fund',
      targetAmount: 2500000,
      currentAmount: 1200000,
      deadline: addDaysStr(now, 90),
      description: 'Dedicated family health safety buffer.',
      createdBy: 'Grace Okello',
      createdAt: isoNow,
    },
  ];

  const saccoLoans: SaccoLoanEntry[] = [
    {
      id: 'sac-loan-1',
      memberId: 'mem-2',
      memberName: 'Grace Okello',
      memberRole: 'Parent',
      amountRequested: 300000,
      amountRepaid: 0,
      purpose: 'Term 1 School Fees Advance',
      interestRate: 0,
      status: 'Disbursed',
      requiredApproverRole: 'Sacco Chairman (Dad)',
      approvedBy: 'Head of Household',
      createdAt: addDaysStr(now, -15),
    },
  ];

  return {
    familyMembers,
    announcements,
    messages,
    notifications,
    requests,
    recurringRules,
    bills: [...historicalBills, ...currentMonthBills],
    expenses,
    meals,
    recipes: DEFAULT_HOUSEHOLD_RECIPES.map((r) => ({ ...r, tags: [...r.tags], ingredients: [...r.ingredients] })),
    tasks,
    events: syncMemberBirthdaysToEvents(familyMembers, events, y),
    ledgerAccounts,
    ledgerTransactions,
    categoryBudgets,
    shoppingList,
    inventory,
    socialPosts,
    prayerRequests,
    saccoDeposits,
    saccoGoals,
    saccoLoans,
    saccoWallets: ensureHouseholdSaccoWallets(familyMembers, [], saccoDeposits, saccoLoans),
    preferences: {
      currency: 'UGX',
      householdName: 'Basaliza Hub',
      monthlySpendingCap: 2300000,
      accentTheme: 'teal',
      colorMode: 'light',
      activeMemberId: 'mem-1',
      defaultInventoryAlertThreshold: 2,
      emailInvitationRuleEnabled: false,
      autoSignoutMinutes: 5,
      strictExternalEmailBlocked: true,
      requireMealValidation: false,
      autoGenerateRecurringBills: true,
    },
    lastCycleSyncAt: isoNow,
    lastSyncedAt: isoNow,
    deviceSyncs: createSeedDeviceSyncs(familyMembers, now),
    auditLogs: createSeedAuditLogs(now),
  };
}

export const DAILY_PRAYER_REQUEST_TEMPLATES: { intention: string; category: PrayerRequest['category'] }[] = [
  { intention: 'Grant our family peace, harmony, and steadfast love in Christ today.', category: 'Family Peace' },
  { intention: 'Provide for our daily needs, financial stability, and honest employment.', category: 'Provision' },
  { intention: 'Heal the sick, comfort the grieving, and restore strength to the weary.', category: 'Healing' },
  { intention: 'Guide our children in their studies, wisdom, and moral development.', category: 'Guidance' },
  { intention: 'Endless thanksgiving for the manifold blessings of faith, home, and daily bread.', category: 'Thanksgiving' },
  { intention: 'Protect our home from all harm, division, and spiritual fatigue.', category: 'Family Peace' },
  { intention: 'Grant strength and grace to our household administrator and leaders.', category: 'Guidance' },
];

export function syncDailyPrayerRequests(
  existingRequests: PrayerRequest[] = [],
  now = new Date()
): PrayerRequest[] {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const dateStr = `${y}-${m}-${d}`;
  const dailyId = `pray-daily-${dateStr}`;

  const alreadyExists = existingRequests.some((r) => r.id === dailyId || r.createdAt.startsWith(dateStr));
  if (alreadyExists) {
    return existingRequests;
  }

  const dayOfYear = Math.floor((now.getTime() - new Date(y, 0, 0).getTime()) / 86400000);
  const template = DAILY_PRAYER_REQUEST_TEMPLATES[dayOfYear % DAILY_PRAYER_REQUEST_TEMPLATES.length];

  const dailyReq: PrayerRequest = {
    id: dailyId,
    authorId: 'system-daily',
    authorName: 'Daily Family Altar',
    intention: template.intention,
    category: template.category,
    prayedByMemberIds: [],
    createdAt: `${dateStr}T06:00:00.000Z`,
  };

  return [dailyReq, ...existingRequests];
}

export function createSeedAuditLogs(now = new Date()): AuditLogEntry[] {
  const isoNow = now.toISOString();
  return [
    {
      id: 'audit-init-1',
      timestamp: isoNow,
      eventType: 'SYSTEM_INITIALIZED',
      category: 'System',
      actorName: 'System Administrator',
      target: 'Home Management Hub',
      description: 'System initialized with role-based rights control and clean ledger state.',
      severity: 'info',
    },
    {
      id: 'audit-init-2',
      timestamp: isoNow,
      eventType: 'SECURITY_POLICY_ENFORCED',
      category: 'Security',
      actorName: 'Security Daemon',
      target: 'Authentication Engine',
      description: '5-minute session timeout active. Outbound external emails restricted to verified channels.',
      severity: 'security',
    },
    {
      id: 'audit-init-3',
      timestamp: isoNow,
      eventType: 'ACCOUNT_PROVISIONED',
      category: 'User Management',
      actorName: 'System',
      target: 'innocent.basaliza@homemanagementhub.local',
      description: 'Administrator account provisioned with full system rights and emergency access.',
      severity: 'success',
    },
  ];
}

export function purgeMockDataForDeployment(current?: HubState, now = new Date()): HubState {
  const isoNow = now.toISOString();
  const seed = createSeedState(now);

  const existingAdmins = (current?.familyMembers ?? seed.familyMembers).filter(
    (m) =>
      !m.id.startsWith('mem-hh-admin-') &&
      (m.role === 'System Administrator' ||
        m.id === 'mem-admin' ||
        m.id.startsWith('mem-admin-') ||
        m.email?.toLowerCase() === 'innocent.basaliza@homemanagementhub.local' ||
        m.email?.toLowerCase() === 'homemanagement-hub.com')
  );

  const primarySource =
    existingAdmins.find((a) => Boolean(a.pinHash && !a.mustChangePin)) ??
    existingAdmins.find((a) => Boolean(a.pinHash)) ??
    existingAdmins.find((a) => a.id === 'mem-admin') ??
    existingAdmins[0] ??
    seed.familyMembers[0];

  const sanitizedAdmins: FamilyMember[] = [
    {
      id: 'mem-admin',
      name:
        !primarySource.name?.trim() || primarySource.name.trim() === 'System Administrator'
          ? 'Innocent Basaliza'
          : primarySource.name.trim(),
      firstName:
        primarySource.firstName?.trim() && primarySource.firstName.trim() !== 'System'
          ? primarySource.firstName.trim()
          : 'Innocent',
      middleName: primarySource.middleName,
      surname:
        primarySource.surname?.trim() && primarySource.surname.trim() !== 'Administrator'
          ? primarySource.surname.trim()
          : 'Basaliza',
      role: 'System Administrator',
      email:
        primarySource.email?.trim() &&
        primarySource.email.trim() !== '—' &&
        primarySource.email.trim().toLowerCase() !== 'homemanagement-hub.com'
          ? primarySource.email.trim()
          : 'innocent.basaliza@homemanagementhub.local',
      phone: primarySource.phone,
      photoUrl: primarySource.photoUrl,
      birthday: primarySource.birthday,
      dietaryNotes: primarySource.dietaryNotes,
      accountLabel: primarySource.accountLabel?.trim() || 'sysadmin',
      isAdmin: true,
      rights: getDefaultMemberRights('System Administrator', true, false),
      notificationPrefs: primarySource.notificationPrefs ?? createDefaultNotificationPrefs(),
      pinHash: primarySource.pinHash,
      pinSalt: primarySource.pinSalt,
      mustChangePin: primarySource.mustChangePin,
      tempPinIssuedAt: primarySource.tempPinIssuedAt,
      createdAt: primarySource.createdAt || isoNow,
    },
  ];

  const existingPrefs = current?.preferences ?? seed.preferences;
  const corePreferences: HubPreferences = {
    householdId: existingPrefs.householdId ?? 'hh-primary',
    currency: existingPrefs.currency ?? 'UGX',
    householdName:
      existingPrefs.residenceSetupCompleted &&
      existingPrefs.householdName &&
      existingPrefs.householdName !== 'Family Residence' &&
      existingPrefs.householdName !== 'Home Management Hub'
        ? existingPrefs.householdName
        : 'Basaliza Hub',
    monthlySpendingCap: existingPrefs.monthlySpendingCap ?? 2500000,
    accentTheme: existingPrefs.accentTheme ?? 'teal',
    colorMode: existingPrefs.colorMode ?? 'light',
    activeMemberId: sanitizedAdmins[0].id,
    defaultInventoryAlertThreshold: existingPrefs.defaultInventoryAlertThreshold ?? 2,
    categoryAlertThresholds: existingPrefs.categoryAlertThresholds,
    emailInvitationRuleEnabled: false,
    autoSignoutMinutes: existingPrefs.autoSignoutMinutes ?? 5,
    strictExternalEmailBlocked: true,
    requireMealValidation: existingPrefs.requireMealValidation ?? false,
    autoGenerateRecurringBills: existingPrefs.autoGenerateRecurringBills ?? true,
    residenceAddress: existingPrefs.residenceAddress ?? '',
    residenceAddedBy: existingPrefs.residenceAddedBy,
    residenceAddedAt: existingPrefs.residenceAddedAt,
    residenceNotes: existingPrefs.residenceNotes,
    residenceSetupCompleted: existingPrefs.residenceSetupCompleted ?? false,
  };

  const purgeAuditEntry: AuditLogEntry = {
    id: `audit-purge-${Date.now()}`,
    timestamp: isoNow,
    eventType: 'PRE_DEPLOYMENT_PURGE',
    category: 'System',
    actorName: 'System Administrator',
    target: 'Production Database',
    description:
      'Purged all test transactions, ledger entries, and mock household data while preserving core configurations and administrator account before public deployment. Residence to be added by Head of House.',
    severity: 'security',
  };

  const existingAuditLogs = Array.isArray(current?.auditLogs) ? current.auditLogs : [];

  return {
    familyMembers: sanitizedAdmins,
    ledgerAccounts: [],
    ledgerTransactions: [],
    requests: [],
    customRequestItems: {},
    customBillCategories: Array.isArray(current?.customBillCategories)
      ? current.customBillCategories
      : [],
    prayerRequests: [],
    bills: [],
    expenses: [],
    messages: [],
    tasks: [],
    events: [],
    meals: [],
    recipes: mergeCatalogRecipes(current?.recipes),
    shoppingList: [],
    inventory: [],
    announcements: [],
    socialPosts: [],
    notifications: [],
    recurringRules: [],
    categoryBudgets: DEFAULT_CORE_CATEGORY_BUDGETS.map((b) => ({ ...b })),
    preferences: corePreferences,
    lastCycleSyncAt: isoNow,
    lastSyncedAt: isoNow,
    deviceSyncs: [],
    auditLogs: [purgeAuditEntry, ...existingAuditLogs],
  };
}

export const createPublishedProductionState = purgeMockDataForDeployment;
export const purgeTestDataForDeployment = purgeMockDataForDeployment;
