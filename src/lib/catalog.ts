export const AISLES = [
  { id: "produce", label: "Овощи и фрукты" },
  { id: "dairy", label: "Молочное и яйца" },
  { id: "meat", label: "Мясо и рыба" },
  { id: "grocery", label: "Бакалея" },
  { id: "bakery", label: "Хлеб" },
  { id: "drinks", label: "Напитки" },
  { id: "frozen", label: "Заморозка" },
  { id: "sweets", label: "Сладости" },
  { id: "household", label: "Быт" },
  { id: "other", label: "Другое" },
] as const;

export type AisleId = (typeof AISLES)[number]["id"];

export const UNITS = ["шт", "кг", "г", "л", "мл", "уп"] as const;
export type Unit = (typeof UNITS)[number];

export type Product = {
  name: string;
  aisle: AisleId;
  unit: Unit;
  aliases: string[];
};

type Seed = readonly [name: string, aisle: AisleId, unit: Unit, ...aliases: string[]];

const SEED: readonly Seed[] = [
  ["Яблоки", "produce", "кг", "яблоко"],
  ["Бананы", "produce", "кг", "банан"],
  ["Апельсины", "produce", "кг", "апельсин"],
  ["Мандарины", "produce", "кг", "мандарин"],
  ["Лимон", "produce", "шт"],
  ["Лайм", "produce", "шт"],
  ["Груши", "produce", "кг", "груша"],
  ["Виноград", "produce", "кг"],
  ["Клубника", "produce", "кг"],
  ["Черника", "produce", "уп"],
  ["Арбуз", "produce", "шт"],
  ["Дыня", "produce", "шт"],
  ["Персики", "produce", "кг", "персик"],
  ["Слива", "produce", "кг"],
  ["Киви", "produce", "шт"],
  ["Авокадо", "produce", "шт"],
  ["Помидоры", "produce", "кг", "помидор", "томаты", "томат"],
  ["Огурцы", "produce", "кг", "огурец"],
  ["Картофель", "produce", "кг", "картошка", "картофан"],
  ["Морковь", "produce", "кг"],
  ["Лук", "produce", "кг", "лук репчатый"],
  ["Лук зелёный", "produce", "шт", "зеленый лук"],
  ["Чеснок", "produce", "шт"],
  ["Капуста", "produce", "шт", "капуста белокочанная"],
  ["Пекинская капуста", "produce", "шт"],
  ["Цветная капуста", "produce", "шт"],
  ["Брокколи", "produce", "шт"],
  ["Кабачок", "produce", "шт"],
  ["Баклажан", "produce", "шт"],
  ["Перец болгарский", "produce", "кг", "болгарский перец", "перец"],
  ["Перец чили", "produce", "шт"],
  ["Свёкла", "produce", "кг", "свекла"],
  ["Редис", "produce", "уп"],
  ["Укроп", "produce", "уп", "зелень"],
  ["Петрушка", "produce", "уп"],
  ["Кинза", "produce", "уп"],
  ["Салат", "produce", "уп", "листья салата", "айсберг"],
  ["Шпинат", "produce", "уп"],
  ["Грибы", "produce", "кг", "шампиньоны"],
  ["Кукуруза", "produce", "шт"],
  ["Имбирь", "produce", "шт"],
  ["Сельдерей", "produce", "шт"],
  ["Тыква", "produce", "кг"],
  ["Молоко", "dairy", "л"],
  ["Молоко безлактозное", "dairy", "л"],
  ["Кефир", "dairy", "л"],
  ["Ряженка", "dairy", "л"],
  ["Сметана", "dairy", "уп"],
  ["Творог", "dairy", "уп", "творожок"],
  ["Йогурт", "dairy", "уп"],
  ["Сыр", "dairy", "кг"],
  ["Масло сливочное", "dairy", "уп", "сливочное масло"],
  ["Сливки", "dairy", "мл"],
  ["Яйца", "dairy", "шт", "яйцо", "десяток"],
  ["Сгущёнка", "dairy", "уп", "сгущенка"],
  ["Брынза", "dairy", "уп"],
  ["Творожный сыр", "dairy", "уп"],
  ["Курица", "meat", "кг"],
  ["Куриное филе", "meat", "кг", "филе курицы", "грудка"],
  ["Говядина", "meat", "кг"],
  ["Свинина", "meat", "кг"],
  ["Индейка", "meat", "кг"],
  ["Фарш говяжий", "meat", "кг", "фарш"],
  ["Фарш куриный", "meat", "кг"],
  ["Фарш свиной", "meat", "кг"],
  ["Бекон", "meat", "уп"],
  ["Сосиски", "meat", "уп"],
  ["Колбаса", "meat", "кг"],
  ["Ветчина", "meat", "уп"],
  ["Пельмени", "meat", "уп"],
  ["Котлеты", "meat", "уп"],
  ["Печень", "meat", "кг"],
  ["Рыба", "meat", "кг"],
  ["Лосось", "meat", "кг", "семга", "сёмга"],
  ["Форель", "meat", "кг"],
  ["Минтай", "meat", "кг"],
  ["Сельдь", "meat", "уп", "селедка"],
  ["Креветки", "meat", "уп"],
  ["Крабовые палочки", "meat", "уп"],
  ["Рис", "grocery", "кг"],
  ["Гречка", "grocery", "кг", "гречневая крупа"],
  ["Макароны", "grocery", "уп", "паста", "спагетти"],
  ["Овсянка", "grocery", "уп", "овсяные хлопья", "геркулес"],
  ["Мука", "grocery", "кг"],
  ["Сахар", "grocery", "кг"],
  ["Соль", "grocery", "уп"],
  ["Масло подсолнечное", "grocery", "л", "растительное масло"],
  ["Масло оливковое", "grocery", "л", "оливковое масло"],
  ["Уксус", "grocery", "мл"],
  ["Томатная паста", "grocery", "уп"],
  ["Кетчуп", "grocery", "уп"],
  ["Майонез", "grocery", "уп"],
  ["Горчица", "grocery", "уп"],
  ["Соевый соус", "grocery", "мл"],
  ["Горох", "grocery", "кг"],
  ["Фасоль", "grocery", "уп"],
  ["Чечевица", "grocery", "кг"],
  ["Хлопья", "grocery", "уп", "кукурузные хлопья"],
  ["Мюсли", "grocery", "уп"],
  ["Чай", "grocery", "уп"],
  ["Кофе", "grocery", "уп"],
  ["Какао", "grocery", "уп"],
  ["Перец чёрный", "grocery", "уп", "черный перец"],
  ["Лавровый лист", "grocery", "уп"],
  ["Дрожжи", "grocery", "уп"],
  ["Панировочные сухари", "grocery", "уп"],
  ["Бульон", "grocery", "уп", "бульонные кубики"],
  ["Консервы рыбные", "grocery", "уп", "тунец", "сайра"],
  ["Горошек консервированный", "grocery", "уп", "зеленый горошек"],
  ["Кукуруза консервированная", "grocery", "уп"],
  ["Хлеб", "bakery", "шт"],
  ["Батон", "bakery", "шт", "батон нарезной"],
  ["Бородинский", "bakery", "шт", "хлеб бородинский"],
  ["Лаваш", "bakery", "шт"],
  ["Багет", "bakery", "шт"],
  ["Булочки", "bakery", "шт", "булочка"],
  ["Лепёшки", "bakery", "шт", "лепешки"],
  ["Хлебцы", "bakery", "уп"],
  ["Пирожки", "bakery", "шт"],
  ["Вода", "drinks", "л", "вода питьевая"],
  ["Вода газированная", "drinks", "л", "газировка"],
  ["Сок", "drinks", "л"],
  ["Морс", "drinks", "л"],
  ["Лимонад", "drinks", "л"],
  ["Квас", "drinks", "л"],
  ["Кола", "drinks", "л"],
  ["Пиво", "drinks", "л"],
  ["Вино", "drinks", "л"],
  ["Компот", "drinks", "л"],
  ["Энергетик", "drinks", "шт"],
  ["Овощи замороженные", "frozen", "уп", "замороженные овощи"],
  ["Ягоды замороженные", "frozen", "уп"],
  ["Мороженое", "frozen", "уп"],
  ["Пицца замороженная", "frozen", "шт", "пицца"],
  ["Картофель фри", "frozen", "уп"],
  ["Блинчики", "frozen", "уп", "блины"],
  ["Вареники", "frozen", "уп"],
  ["Тесто слоёное", "frozen", "уп", "слоеное тесто"],
  ["Шоколад", "sweets", "шт"],
  ["Печенье", "sweets", "уп"],
  ["Конфеты", "sweets", "уп"],
  ["Вафли", "sweets", "уп"],
  ["Пряники", "sweets", "уп"],
  ["Мёд", "sweets", "уп", "мед"],
  ["Варенье", "sweets", "уп"],
  ["Зефир", "sweets", "уп"],
  ["Халва", "sweets", "уп"],
  ["Чипсы", "sweets", "уп"],
  ["Сухарики", "sweets", "уп"],
  ["Орехи", "sweets", "уп"],
  ["Семечки", "sweets", "уп"],
  ["Туалетная бумага", "household", "уп"],
  ["Бумажные полотенца", "household", "уп"],
  ["Салфетки", "household", "уп"],
  ["Средство для посуды", "household", "уп", "фейри", "для мытья посуды"],
  ["Стиральный порошок", "household", "уп"],
  ["Гель для стирки", "household", "уп"],
  ["Капсулы для стирки", "household", "уп"],
  ["Кондиционер для белья", "household", "уп"],
  ["Губки", "household", "уп"],
  ["Пакеты для мусора", "household", "уп", "мусорные пакеты"],
  ["Фольга", "household", "уп"],
  ["Пищевая плёнка", "household", "уп", "пищевая пленка"],
  ["Пакеты", "household", "уп"],
  ["Мыло", "household", "шт"],
  ["Шампунь", "household", "уп"],
  ["Гель для душа", "household", "уп"],
  ["Зубная паста", "household", "шт"],
  ["Зубная щётка", "household", "шт", "зубная щетка"],
  ["Корм для кошек", "other", "уп", "кошачий корм"],
  ["Корм для собак", "other", "уп"],
];

export const PRODUCTS: Product[] = SEED.map(([name, aisle, unit, ...aliases]) => ({
  name,
  aisle,
  unit,
  aliases,
}));

export const QUICK_PICKS = [
  "Молоко",
  "Хлеб",
  "Яйца",
  "Картофель",
  "Курица",
  "Вода",
  "Бананы",
  "Сыр",
] as const;

export function aisleLabel(id: string): string {
  return AISLES.find((aisle) => aisle.id === id)?.label ?? "Другое";
}

export function normalizeQuery(value: string): string {
  return value.toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ").trim();
}

export function productByName(name: string): Product | undefined {
  const needle = normalizeQuery(name);
  return PRODUCTS.find((product) => normalizeQuery(product.name) === needle);
}

export function searchProducts(query: string, limit = 8): Product[] {
  const needle = normalizeQuery(query);
  if (!needle) return [];
  return PRODUCTS
    .map((product) => {
      const name = normalizeQuery(product.name);
      let score = 0;
      if (name.startsWith(needle)) score = 4;
      else if (name.includes(needle)) score = 3;
      else if (product.aliases.some((alias) => normalizeQuery(alias).startsWith(needle))) score = 2;
      else if (product.aliases.some((alias) => normalizeQuery(alias).includes(needle))) score = 1;
      return { product, score };
    })
    .filter((row) => row.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || a.product.name.localeCompare(b.product.name, "ru"),
    )
    .slice(0, limit)
    .map((row) => row.product);
}
