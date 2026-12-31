export type RecipeIngredient = {
  name: string;
  qty: string | null;
  unit: string | null;
  atHome: boolean;
};

export type RecipeTemplate = {
  id: string;
  title: string;
  servings: number;
  ingredients: RecipeIngredient[];
  steps: string[];
};

export const RECIPE_TEMPLATES: RecipeTemplate[] = [
  {
    id: "omelet",
    title: "Омлет",
    servings: 2,
    ingredients: [
      { name: "Яйца", qty: "4", unit: "шт", atHome: false },
      { name: "Молоко", qty: "100", unit: "мл", atHome: false },
      { name: "Масло сливочное", qty: "20", unit: "г", atHome: true },
      { name: "Соль", qty: null, unit: null, atHome: true },
    ],
    steps: [
      "Яйца взбить с молоком и щепоткой соли.",
      "Масло растопить на сковороде.",
      "Вылить смесь и жарить под крышкой 3–4 минуты.",
    ],
  },
  {
    id: "pasta",
    title: "Паста",
    servings: 2,
    ingredients: [
      { name: "Макароны", qty: "200", unit: "г", atHome: false },
      { name: "Томатная паста", qty: "70", unit: "г", atHome: false },
      { name: "Чеснок", qty: "2", unit: "шт", atHome: true },
      { name: "Масло оливковое", qty: "15", unit: "мл", atHome: true },
      { name: "Сыр", qty: "40", unit: "г", atHome: false },
    ],
    steps: [
      "Макароны отварить до готовности.",
      "Чеснок обжарить на масле, добавить томатную пасту и ложку воды.",
      "Смешать с пастой и посыпать сыром.",
    ],
  },
  {
    id: "soup",
    title: "Куриный суп",
    servings: 4,
    ingredients: [
      { name: "Курица", qty: "0.5", unit: "кг", atHome: false },
      { name: "Картофель", qty: "3", unit: "шт", atHome: false },
      { name: "Морковь", qty: "1", unit: "шт", atHome: false },
      { name: "Лук", qty: "1", unit: "шт", atHome: false },
      { name: "Макароны", qty: "50", unit: "г", atHome: false },
      { name: "Соль", qty: null, unit: null, atHome: true },
    ],
    steps: [
      "Курицу залить водой и варить 30 минут, снять пену.",
      "Добавить лук, морковь и картофель.",
      "За 5 минут до конца всыпать макароны и посолить.",
    ],
  },
];

export function recipeTemplate(id: string): RecipeTemplate | undefined {
  return RECIPE_TEMPLATES.find((item) => item.id === id);
}
