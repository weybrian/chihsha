const priceLabels = ["免費服務", "$", "$$", "$$$", "$$$$"];
const priceValues = ["FREE", "INEXPENSIVE", "MODERATE", "EXPENSIVE", "VERY_EXPENSIVE"];
const mealGroups = [
  { id: "taiwan", label: "台灣料理", types: ["taiwanese_restaurant"] },
  { id: "chinese", label: "中式料理", types: ["chinese_restaurant"] },
  { id: "japanese", label: "日式料理", types: ["japanese_restaurant", "sushi_restaurant", "ramen_restaurant"] },
  { id: "korean", label: "韓式料理", types: ["korean_restaurant"] },
  { id: "western", label: "西式料理", types: ["american_restaurant", "italian_restaurant", "french_restaurant", "greek_restaurant", "pizza_restaurant", "hamburger_restaurant"] },
  { id: "southeast", label: "東南亞料理", types: ["thai_restaurant", "vietnamese_restaurant", "indonesian_restaurant", "malaysian_restaurant"] },
  { id: "hotpot", label: "火鍋／燒烤", types: ["hot_pot_restaurant", "barbecue_restaurant", "korean_barbecue_restaurant", "steak_house"] },
  { id: "noodles", label: "麵食／小吃", types: ["noodle_shop", "ramen_restaurant", "sandwich_shop", "snack_bar"] },
  { id: "fastfood", label: "速食／漢堡", types: ["fast_food_restaurant", "hamburger_restaurant"] },
  { id: "cafe", label: "咖啡／飲料", types: ["cafe", "coffee_shop", "tea_house", "juice_shop"] },
  { id: "dessert", label: "甜點／烘焙／冰品", types: ["bakery", "ice_cream_shop", "dessert_shop"] },
  { id: "vegetarian", label: "素食／蔬食", types: ["vegetarian_restaurant", "vegan_restaurant"] },
];

function savedPriceRange(filters) {
  const min = Math.max(1, Number(filters.minPriceLevel));
  return [min, Math.max(min, Number(filters.maxPriceLevel))];
}
