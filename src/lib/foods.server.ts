// Small built-in nutrition table used by the AI meal scan.
//
// The AI only says WHAT is on the plate and HOW MANY GRAMS (and picks an id from this
// list). Calories and macros are then computed here from per-100 g values, which is far
// more consistent than letting the model guess totals.
//
// Values are per 100 g of food as eaten (cooked where it says so). Generic foods follow
// USDA FoodData Central (SR Legacy / Foundation) figures, rounded. Croatian / regional
// dishes ("hr" group) are typical home-recipe averages and are approximate by nature.
//
// Row: [id, English name, Croatian / other names (comma separated), kcal, protein, carbs, fat]

type Row = [string, string, string, number, number, number, number];

const ROWS: Row[] = [
  // Grains, bread, potatoes
  ["rice_white_cooked", "White rice, cooked", "riža kuhana", 130, 2.7, 28.2, 0.3],
  ["rice_brown_cooked", "Brown rice, cooked", "smeđa riža", 123, 2.7, 25.6, 1],
  ["rice_dry", "Rice, uncooked", "riža sirova", 360, 6.6, 79.3, 0.6],
  ["pasta_cooked", "Pasta, cooked", "tjestenina kuhana, špageti, njoki", 158, 5.8, 30.9, 0.9],
  ["pasta_dry", "Pasta, uncooked", "tjestenina suha", 371, 13, 74.7, 1.5],
  ["bread_white", "White bread", "bijeli kruh, polubijeli kruh", 266, 7.6, 50.6, 3.3],
  ["bread_wholegrain", "Wholegrain bread", "integralni kruh, crni kruh", 252, 12.4, 42.7, 3.5],
  ["bread_rye", "Rye bread", "raženi kruh", 259, 8.5, 48.3, 3.3],
  ["bread_roll", "Bread roll / bun", "pecivo, kifla, žemlja", 290, 9, 55, 3.5],
  ["tortilla", "Wheat tortilla / wrap", "tortilja", 306, 8.2, 50.6, 8],
  ["croissant", "Croissant", "kroasan", 406, 8.2, 45.8, 21],
  ["oats_dry", "Oats, dry", "zobene pahuljice", 379, 13.2, 67.7, 6.5],
  ["oatmeal_cooked", "Oatmeal / porridge, cooked in water", "zobena kaša", 71, 2.5, 12, 1.5],
  ["muesli", "Muesli", "musli", 367, 9.7, 66, 5.9],
  ["granola", "Granola", "granola", 471, 10, 64, 20],
  ["cornflakes", "Corn flakes", "kukuruzne pahuljice", 357, 7.5, 84, 0.4],
  ["couscous_cooked", "Couscous, cooked", "kus kus", 112, 3.8, 23.2, 0.2],
  ["quinoa_cooked", "Quinoa, cooked", "kvinoja", 120, 4.4, 21.3, 1.9],
  ["polenta_cooked", "Polenta, cooked", "palenta, žganci", 70, 1.6, 15, 0.3],
  [
    "potato_boiled",
    "Potato, boiled",
    "kuhani krumpir, krumpir salata bez majoneze",
    87,
    1.9,
    20.1,
    0.1,
  ],
  ["potato_roasted", "Potato, roasted with oil", "pečeni krumpir", 150, 2.5, 22, 5.5],
  ["mashed_potato", "Mashed potato (milk, butter)", "pire krumpir", 113, 1.9, 16.8, 4.2],
  ["french_fries", "French fries", "pomfrit", 312, 3.4, 41.4, 14.7],
  ["sweet_potato", "Sweet potato, baked", "batat", 90, 2, 20.7, 0.2],
  ["pizza", "Pizza (cheese / ham)", "pizza margarita, capricciosa", 266, 11.4, 33.3, 9.7],

  // Meat, fish, eggs
  ["chicken_breast_cooked", "Chicken breast, cooked", "pileća prsa, piletina", 165, 31, 0, 3.6],
  ["chicken_breast_raw", "Chicken breast, raw", "pileća prsa sirova", 120, 22.5, 0, 2.6],
  [
    "chicken_thigh_cooked",
    "Chicken thigh / leg, cooked",
    "pileći batak, zabatak",
    209,
    26,
    0,
    10.9,
  ],
  ["chicken_wings", "Chicken wings, roasted", "pileća krilca", 266, 27, 0, 17],
  [
    "chicken_breaded",
    "Breaded fried chicken / nuggets",
    "pohana piletina, nuggets",
    260,
    20,
    13,
    14,
  ],
  ["turkey_breast_cooked", "Turkey breast, cooked", "puretina", 135, 30, 0, 1],
  [
    "beef_ground_cooked",
    "Ground beef, cooked",
    "mljevena junetina, mljeveno meso",
    250,
    26,
    0,
    15.4,
  ],
  ["beef_steak_cooked", "Beef steak, cooked", "biftek, junetina, odrezak", 217, 26, 0, 12],
  [
    "pork_cooked",
    "Pork loin / chop, cooked",
    "svinjetina, kotlet, svinjski odrezak",
    210,
    28,
    0,
    10,
  ],
  [
    "schnitzel",
    "Breaded pork / veal schnitzel",
    "bečki odrezak, pohani odrezak, pohana svinjetina",
    260,
    18,
    12,
    15,
  ],
  ["bacon_cooked", "Bacon, cooked", "slanina, panceta", 541, 37, 1.4, 42],
  ["ham", "Cooked ham", "šunka", 145, 21, 1.5, 5.5],
  ["prosciutto", "Prosciutto / dry-cured ham", "pršut", 268, 27, 0, 18],
  ["salami", "Salami", "salama, kobasica suha", 407, 22, 1.5, 34],
  ["sausage_frankfurter", "Frankfurter / hot dog", "hrenovka, kobasica", 290, 11, 2, 26],
  ["salmon_cooked", "Salmon, cooked", "losos", 206, 22, 0, 12.4],
  [
    "white_fish_cooked",
    "White fish (cod, hake), cooked",
    "oslić, bakalar, brancin, orada, riba",
    105,
    22.8,
    0,
    0.9,
  ],
  ["tuna_canned_water", "Tuna, canned in water", "tuna u vodi", 116, 25.5, 0, 0.8],
  ["tuna_canned_oil", "Tuna, canned in oil, drained", "tuna u ulju", 198, 29, 0, 8.2],
  ["sardines_canned", "Sardines, canned in oil", "srdele, sardine", 208, 24.6, 0, 11.5],
  ["shrimp_cooked", "Shrimp / prawns, cooked", "kozice, škampi", 99, 24, 0.2, 0.3],
  ["squid_fried", "Fried squid / calamari", "pohane lignje, pržene lignje", 175, 17.9, 7.8, 7.5],
  ["squid_grilled", "Grilled squid", "lignje na žaru", 110, 19, 3, 2],
  ["egg_boiled", "Egg, boiled or raw (1 large ≈ 50 g)", "jaje kuhano", 155, 12.6, 1.1, 10.6],
  ["egg_fried", "Egg, fried", "jaje na oko, pržena jaja", 196, 13.6, 0.8, 15],
  ["eggs_scrambled", "Scrambled eggs / omelette", "kajgana, omlet", 149, 10, 1.6, 11],
  ["egg_white", "Egg white", "bjelanjak", 52, 10.9, 0.7, 0.2],

  // Dairy
  ["milk_whole", "Milk 3.2-3.8%", "mlijeko punomasno", 64, 3.3, 4.7, 3.6],
  ["milk_low_fat", "Milk 0.9-2.8%", "mlijeko 2,8%, mlijeko 1,5%, light mlijeko", 50, 3.4, 4.8, 2],
  ["yogurt_plain", "Plain yogurt", "jogurt, tekući jogurt", 61, 3.5, 4.7, 3.3],
  ["greek_yogurt_low", "Greek yogurt, 0-2% fat", "grčki jogurt light", 59, 10.2, 3.6, 0.4],
  ["greek_yogurt_full", "Greek yogurt, full fat", "grčki jogurt", 97, 9, 4, 5],
  ["skyr", "Skyr / high-protein yogurt", "skyr, proteinski jogurt, protein puding", 63, 11, 4, 0.2],
  ["kefir", "Kefir", "kefir, acidofil", 52, 3.4, 4.3, 2],
  [
    "fresh_cheese",
    "Fresh cow cheese / cottage cheese",
    "svježi kravlji sir, sir i vrhnje (sir dio)",
    110,
    12,
    3,
    5,
  ],
  [
    "hard_cheese",
    "Hard / semi-hard cheese (gouda, edam)",
    "gauda, edamer, trapist, tvrdi sir",
    356,
    25,
    2,
    27,
  ],
  ["paski_sir", "Pag cheese / aged sheep cheese", "paški sir, ovčji sir", 410, 28, 1, 32],
  ["mozzarella", "Mozzarella, fresh", "mozzarella", 250, 18, 1, 19],
  ["feta", "Feta / white brined cheese", "feta, bijeli sir", 264, 14.2, 4.1, 21.3],
  ["parmesan", "Parmesan", "parmezan, grana padano", 392, 35.8, 3.2, 25.8],
  ["cream_cheese", "Cream cheese", "krem sir, philadelphia", 342, 6, 4, 34],
  ["sour_cream", "Sour cream 12-20%", "kiselo vrhnje", 160, 3, 4, 15],
  [
    "cream_whipping",
    "Cooking / whipping cream",
    "slatko vrhnje, vrhnje za kuhanje",
    300,
    2.4,
    3.5,
    31,
  ],
  ["kajmak", "Kajmak", "kajmak", 380, 5, 3, 39],
  ["butter", "Butter", "maslac, putar", 717, 0.9, 0.1, 81],
  ["whey_protein", "Whey protein powder", "protein u prahu, whey", 390, 78, 8, 6],
  ["ice_cream", "Ice cream", "sladoled", 207, 3.5, 23.6, 11],

  // Fats, nuts, spreads, sauces
  [
    "olive_oil",
    "Olive oil / any cooking oil",
    "maslinovo ulje, suncokretovo ulje, ulje",
    884,
    0,
    0,
    100,
  ],
  ["mayonnaise", "Mayonnaise", "majoneza", 680, 1, 0.6, 75],
  ["ketchup", "Ketchup", "kečap", 112, 1.2, 26, 0.2],
  [
    "tomato_sauce",
    "Tomato sauce / passata",
    "umak od rajčice, pelati, pasirana rajčica",
    35,
    1.5,
    7,
    0.3,
  ],
  ["pesto", "Pesto", "pesto", 450, 5, 6, 45],
  ["peanut_butter", "Peanut butter", "maslac od kikirikija", 588, 25, 20, 50],
  [
    "chocolate_spread",
    "Chocolate hazelnut spread",
    "nutella, linolada, čokoladni namaz",
    539,
    6.3,
    57.5,
    30.9,
  ],
  ["almonds", "Almonds", "bademi", 579, 21.2, 21.6, 49.9],
  ["walnuts", "Walnuts", "orasi", 654, 15.2, 13.7, 65.2],
  ["hazelnuts", "Hazelnuts", "lješnjaci", 628, 15, 16.7, 60.8],
  ["peanuts", "Peanuts", "kikiriki", 567, 25.8, 16.1, 49.2],
  ["cashews", "Cashews", "indijski oraščići", 553, 18.2, 30.2, 43.9],
  ["honey", "Honey", "med", 304, 0.3, 82.4, 0],
  ["sugar", "Sugar", "šećer", 387, 0, 100, 0],
  ["jam", "Jam", "pekmez, džem, marmelada", 278, 0.4, 69, 0.1],

  // Fruit
  ["apple", "Apple", "jabuka", 52, 0.3, 13.8, 0.2],
  ["banana", "Banana", "banana", 89, 1.1, 22.8, 0.3],
  ["orange", "Orange", "naranča", 47, 0.9, 11.8, 0.1],
  ["mandarin", "Mandarin / clementine", "mandarina", 53, 0.8, 13.3, 0.3],
  ["pear", "Pear", "kruška", 57, 0.4, 15.2, 0.1],
  ["grapes", "Grapes", "grožđe", 69, 0.7, 18.1, 0.2],
  ["strawberries", "Strawberries", "jagode", 32, 0.7, 7.7, 0.3],
  ["blueberries", "Blueberries", "borovnice", 57, 0.7, 14.5, 0.3],
  ["raspberries", "Raspberries", "maline", 52, 1.2, 11.9, 0.7],
  ["watermelon", "Watermelon", "lubenica", 30, 0.6, 7.6, 0.2],
  ["melon", "Melon", "dinja", 34, 0.8, 8.2, 0.2],
  ["peach", "Peach / nectarine / apricot", "breskva, nektarina, marelica", 42, 0.9, 10, 0.3],
  ["plum", "Plum", "šljiva", 46, 0.7, 11.4, 0.3],
  ["cherries", "Cherries", "trešnje, višnje", 63, 1.1, 16, 0.2],
  ["kiwi", "Kiwi", "kivi", 61, 1.1, 14.7, 0.5],
  ["pineapple", "Pineapple", "ananas", 50, 0.5, 13.1, 0.1],
  ["mango", "Mango", "mango", 60, 0.8, 15, 0.4],
  ["avocado", "Avocado", "avokado", 160, 2, 8.5, 14.7],
  ["figs_fresh", "Figs, fresh", "smokve", 74, 0.8, 19.2, 0.3],
  [
    "dried_fruit",
    "Dried figs / raisins / dates",
    "suhe smokve, grožđice, datulje, suho voće",
    280,
    2.8,
    72,
    0.6,
  ],

  // Vegetables, legumes
  ["tomato", "Tomato", "rajčica, paradajz", 18, 0.9, 3.9, 0.2],
  ["cucumber", "Cucumber", "krastavac", 15, 0.7, 3.6, 0.1],
  ["lettuce", "Lettuce / leafy salad", "zelena salata, rikola, matovilac", 15, 1.4, 2.9, 0.2],
  ["mixed_salad", "Mixed vegetable salad, no dressing", "miješana salata", 20, 1.2, 3.5, 0.2],
  ["cabbage", "Cabbage / coleslaw without dressing", "kupus, kupus salata", 25, 1.3, 5.8, 0.1],
  ["sauerkraut", "Sauerkraut", "kiseli kupus", 19, 0.9, 4.3, 0.1],
  ["carrot", "Carrot", "mrkva", 41, 0.9, 9.6, 0.2],
  ["bell_pepper", "Bell pepper", "paprika", 31, 1, 6, 0.3],
  ["onion", "Onion", "luk", 40, 1.1, 9.3, 0.1],
  ["broccoli", "Broccoli, cooked", "brokula", 35, 2.4, 7.2, 0.4],
  ["cauliflower", "Cauliflower", "cvjetača, karfiol", 25, 1.9, 5, 0.3],
  ["spinach", "Spinach / chard, cooked", "špinat, blitva", 23, 3, 3.8, 0.3],
  [
    "blitva_krumpir",
    "Chard with potato and olive oil",
    "blitva s krumpirom, blitva na lešo",
    95,
    2.2,
    11,
    4.5,
  ],
  ["zucchini", "Zucchini", "tikvice", 17, 1.2, 3.1, 0.3],
  ["eggplant", "Eggplant, cooked", "patlidžan", 35, 0.8, 8.7, 0.2],
  [
    "grilled_vegetables",
    "Grilled vegetables with oil",
    "povrće na žaru, grilano povrće",
    60,
    1.5,
    6,
    3.5,
  ],
  ["green_beans", "Green beans, cooked", "mahune", 35, 1.9, 7.9, 0.3],
  ["peas", "Peas, cooked", "grašak", 84, 5.4, 15.6, 0.2],
  ["corn", "Sweet corn", "kukuruz šećerac", 96, 3.4, 21, 1.5],
  ["mushrooms", "Mushrooms", "gljive, šampinjoni", 22, 3.1, 3.3, 0.3],
  ["olives", "Olives", "masline", 145, 1, 3.8, 15.3],
  ["ajvar", "Ajvar", "ajvar", 100, 1.5, 8, 7],
  ["beans_cooked", "Beans, cooked", "grah kuhani", 127, 8.7, 22.8, 0.5],
  ["chickpeas_cooked", "Chickpeas, cooked", "slanutak, leblebije", 164, 8.9, 27.4, 2.6],
  ["lentils_cooked", "Lentils, cooked", "leća", 116, 9, 20.1, 0.4],
  ["hummus", "Hummus", "humus", 166, 7.9, 14.3, 9.6],
  ["tofu", "Tofu, firm", "tofu", 144, 17.3, 2.8, 8.7],

  // Sweets, snacks, drinks
  ["milk_chocolate", "Milk chocolate", "mliječna čokolada, milka, dorina", 535, 7.7, 59.4, 29.7],
  ["dark_chocolate", "Dark chocolate 70%", "tamna čokolada", 598, 7.8, 45.9, 42.6],
  ["biscuits", "Biscuits / cookies", "keksi, petit beurre, kolačići", 450, 7, 72, 14],
  ["wafers", "Wafers", "napolitanke, oblatne", 520, 6, 60, 28],
  ["cake", "Cake / torte", "torta, kolač", 350, 5, 45, 17],
  ["donut", "Doughnut", "krafna, krafne", 380, 6.5, 45, 19.5],
  ["chips", "Potato chips / crisps", "čips", 536, 7, 53, 34.6],
  ["protein_bar", "Protein bar", "proteinska pločica", 370, 30, 38, 11],
  ["orange_juice", "Fruit juice", "sok od naranče, voćni sok", 45, 0.7, 10.4, 0.2],
  ["soda", "Sugary soft drink", "coca cola, sok gazirani", 42, 0, 10.6, 0],
  ["beer", "Beer", "pivo", 43, 0.5, 3.6, 0],
  ["wine", "Wine", "vino", 83, 0.1, 2.6, 0],
  [
    "coffee_milk",
    "Coffee with milk / cappuccino",
    "kava s mlijekom, bijela kava, kapučino",
    40,
    2.2,
    3.3,
    2,
  ],

  // Croatian and regional dishes (approximate home-recipe values)
  ["hr_sarma", "Sarma (cabbage rolls with meat and rice)", "sarma", 155, 8, 8, 10],
  ["hr_burek_meat", "Burek with meat", "burek s mesom", 290, 10, 23, 18],
  ["hr_burek_cheese", "Burek with cheese", "burek sa sirom, sirnica", 300, 10, 24, 19],
  [
    "hr_pita",
    "Savoury pie (spinach, potato, apple)",
    "zeljanica, krumpiruša, pita, pita od jabuka",
    240,
    6,
    25,
    13,
  ],
  ["hr_cevapi", "Ćevapi", "ćevapi, ćevapčići", 260, 18, 2, 20],
  ["hr_pljeskavica", "Pljeskavica", "pljeskavica, burger meso", 260, 17, 3, 20],
  ["hr_raznjici", "Ražnjići (pork skewers)", "ražnjići", 220, 26, 0, 13],
  ["hr_lepinja", "Lepinja / somun flatbread", "lepinja, somun", 270, 8.5, 53, 2.5],
  [
    "hr_grah_varivo",
    "Bean stew with sausage",
    "grah varivo, grah s kobasicom, ričet",
    125,
    7,
    12,
    5.5,
  ],
  [
    "hr_varivo",
    "Vegetable stew (peas, green beans, potato)",
    "varivo, maneštra, juha s povrćem gusta",
    85,
    4,
    11,
    2.5,
  ],
  ["hr_punjena_paprika", "Stuffed peppers", "punjene paprike", 110, 6, 8, 6],
  ["hr_pasticada", "Pašticada (beef in sauce)", "pašticada", 170, 17, 6, 9],
  ["hr_gulas", "Goulash", "gulaš, perkelt, čobanac", 130, 12, 5, 7],
  ["hr_fis_paprikas", "Fish paprikash / brudet", "fiš paprikaš, brudet", 95, 11, 3, 4],
  ["hr_strukli", "Štrukli, baked with cheese", "štrukli", 240, 9, 22, 13],
  ["hr_musaka", "Moussaka", "musaka", 150, 8, 10, 9],
  ["hr_lasagne", "Lasagne", "lazanje", 150, 8, 13, 7],
  [
    "hr_bolognese",
    "Pasta bolognese (whole dish)",
    "špageti bolonjez, tjestenina s mesnim umakom",
    140,
    7,
    18,
    4.5,
  ],
  [
    "hr_rizoto",
    "Risotto (generic, with meat or seafood)",
    "rižoto, rizi bizi, rižot s plodovima mora",
    140,
    5.5,
    21,
    4,
  ],
  ["hr_crni_rizot", "Black cuttlefish risotto", "crni rižot", 140, 6, 20, 4],
  ["hr_francuska", "Russian salad (with mayonnaise)", "francuska salata", 220, 4, 10, 18],
  ["hr_krumpir_salata", "Potato salad with oil and onion", "krumpir salata", 120, 2, 16, 5.5],
  [
    "hr_juha",
    "Clear soup / broth with noodles",
    "goveđa juha, pileća juha, juha s rezancima",
    35,
    2,
    4,
    1,
  ],
  ["hr_palacinke", "Crêpes, plain", "palačinke", 220, 6, 28, 9],
  ["hr_fritule", "Fritule", "fritule", 340, 6, 45, 15],
  ["hr_kremsnita", "Kremšnita (custard slice)", "kremšnita, krempita", 270, 5, 30, 14],
  ["hr_kulen", "Kulen", "kulen, kulenova seka", 440, 26, 1, 37],
  ["hr_sendvic", "Sandwich (ham and cheese)", "sendvič, tost", 250, 12, 28, 10],
  ["hr_hamburger", "Hamburger in a bun", "hamburger, cheeseburger", 250, 13, 25, 11],
  ["hr_kebab", "Kebab / döner in bread", "kebab, doner, gyros", 215, 12, 20, 10],
];

export type Per100 = { k: number; p: number; c: number; f: number };
export type Food = { id: string; name: string; alt: string; per: Per100 };

export const FOODS: Food[] = ROWS.map(([id, name, alt, k, p, c, f]) => ({
  id,
  name,
  alt,
  per: { k, p, c, f },
}));
const BY_ID = new Map(FOODS.map((x) => [x.id, x]));

/** Compact list for the AI prompt: one "id: names" line per food. */
export const FOOD_LIST_FOR_PROMPT = FOODS.map((x) => `${x.id}: ${x.name}; ${x.alt}`).join("\n");

export function foodById(id: unknown): Food | null {
  return typeof id === "string" ? (BY_ID.get(id.trim()) ?? null) : null;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Last-resort match by name when the model gave no usable id: an exact name or
 * alias match only (a loose match could silently use the wrong food). */
export function foodByName(name: unknown): Food | null {
  if (typeof name !== "string" || !name.trim()) return null;
  const n = norm(name);
  for (const x of FOODS) {
    if (norm(x.name) === n) return x;
    if (x.alt.split(",").some((a) => norm(a) === n)) return x;
  }
  return null;
}
