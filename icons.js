/* Tandem item pictures: a local keyword-to-emoji dictionary.
 * Private (no item name leaves the phone), free, offline and instant.
 * Each line: an emoji, then the words and phrases that call it up. Phrases go before single words. */
(() => {
  const RAW = `
🥛 milk|dairy|oat milk|almond milk|soy milk|buttermilk
🥚 egg|eggs
🧈 butter|ghee
🧀 cheese|paneer|mozzarella|cheddar|parmesan|feta|cottage cheese
🍦 ice cream|kulfi|gelato
🥣 yogurt|yoghurt|curd|dahi|cereal|oats|oatmeal|granola|muesli|porridge
🍞 bread|loaf|toast|bun|buns|pav
🥐 croissant|pastry
🥯 bagel
🫓 roti|chapati|naan|paratha|tortilla|pita|flatbread|wrap
🍚 rice|basmati|jasmine rice|poha|biryani
🌾 flour|atta|maida|besan|wheat|semolina|sooji|rava
🍝 pasta|spaghetti|penne|macaroni|lasagna
🍜 noodles|ramen|maggi|pho|udon
🥫 can|canned|beans|chickpeas|chana|rajma|tomato sauce|soup|baked beans
🫘 lentils|dal|daal|moong|masoor|toor|urad|kidney beans|black beans
🥜 peanut|peanuts|peanut butter|nuts|cashew|cashews|almond|almonds|walnut|walnuts|pistachio|pistachios
🌰 chestnut|hazelnut
🍎 apple|apples
🍏 green apple
🍐 pear|pears
🍊 orange|oranges|mandarin|clementine|tangerine
🍋 lemon|lemons|lime|limes
🍌 banana|bananas
🍉 watermelon
🍇 grape|grapes|raisins
🍓 strawberry|strawberries|berries
🫐 blueberry|blueberries
🍒 cherry|cherries
🍑 peach|peaches|apricot
🥭 mango|mangoes|mangos
🍍 pineapple
🥥 coconut|coconut milk
🥝 kiwi
🍈 melon|cantaloupe|honeydew
🥑 avocado|avocados|guacamole
🍅 tomato|tomatoes
🍆 eggplant|aubergine|brinjal|baingan
🥔 potato|potatoes|aloo
🍠 sweet potato|yam
🥕 carrot|carrots
🌽 corn|sweetcorn|maize
🌶️ chili|chilli|chilies|green chili|jalapeno|pepper flakes
🫑 bell pepper|capsicum|peppers
🥒 cucumber|cucumbers|zucchini|pickle|pickles
🥬 lettuce|spinach|palak|kale|cabbage|bok choy|greens|methi|leafy
🥦 broccoli|cauliflower|gobi
🧄 garlic|lahsun
🧅 onion|onions|shallot|spring onion|scallion
🍄 mushroom|mushrooms
🫛 peas|green peas|matar|edamame|beans green|green beans
🌿 coriander|cilantro|mint|basil|parsley|herbs|curry leaves|dill|rosemary|thyme
🫚 ginger|turmeric|haldi
🧂 salt|spices|masala|garam masala|cumin|jeera|pepper|seasoning|mustard seeds
🍯 honey|jaggery|syrup|maple syrup
🍬 sugar|candy|sweets|mithai
🍫 chocolate|cocoa|nutella
🍪 cookie|cookies|biscuit|biscuits
🍰 cake|cupcake|dessert
🥧 pie
🍩 donut|doughnut
🍿 popcorn
🥨 pretzel|snacks|chips|crisps|namkeen
🫒 olive|olives|olive oil|oil|cooking oil|vinegar
🥩 meat|beef|steak|mutton|lamb|goat
🍗 chicken|drumstick|wings
🥓 bacon|ham|sausage|pepperoni
🐟 fish|salmon|tuna|cod|tilapia
🦐 shrimp|prawn|prawns
🦀 crab|lobster
🍤 tempura
🥟 dumpling|dumplings|momo|momos|samosa
🍕 pizza
🍔 burger|hamburger
🌮 taco|tacos
🌯 burrito
🥪 sandwich|sub
🥗 salad
🍣 sushi
🍱 lunch box|tiffin|bento|meal prep
🍲 curry|stew|sabzi|dinner
🍳 breakfast|cooking|omelette|frying pan
☕ coffee|espresso|latte|cappuccino|beans coffee
🍵 tea|chai|green tea|matcha
🧃 juice|orange juice|apple juice
🥤 soda|cola|coke|pepsi|soft drink|sprite
🧋 boba|bubble tea
💧 water|sparkling water|mineral water|water bottle
🍷 wine
🍺 beer
🥃 whisky|whiskey|rum|vodka|gin|liquor
🧊 ice
🥶 frozen|freezer
🧻 toilet paper|tissue|tissues|paper towel|paper towels|napkins
🧼 soap|hand wash|handwash|body wash|dish soap|detergent|dishwasher tabs
🧴 shampoo|conditioner|lotion|sunscreen|moisturizer|cream|face wash
🪥 toothbrush
🦷 toothpaste|floss|dentist
🪒 razor|shaving|blades
🧽 sponge|scrub|scrubber
🧹 broom|sweep|sweeping|clean|cleaning|mop|vacuum
🗑️ trash|garbage|bin|bins|trash bags|garbage bags|take out trash
🧺 laundry|washing|clothes wash|fold clothes
👕 clothes|shirt|tshirt|t-shirt|top
👖 jeans|pants|trousers
👗 dress|saree|sari|kurta
🧦 socks
👟 shoes|sneakers|trainers
🧥 jacket|coat|hoodie|sweater
🕶️ sunglasses
💄 makeup|lipstick
💊 medicine|medicines|pills|tablets|vitamins|tylenol|advil|ibuprofen|paracetamol|prescription|pharmacy
🩹 bandage|band-aid|first aid
🩺 doctor|checkup|appointment doctor|clinic
🏥 hospital
🍼 baby|formula|bottle|diapers|diaper|wipes
🐶 dog|puppy|dog food|walk the dog
🐱 cat|kitten|cat food|litter
🐾 pet|pets|vet|pet food
🌱 plant|plants|seeds|garden|gardening|water plants|soil
💐 flowers|bouquet
🔋 battery|batteries
💡 bulb|light bulb|lights|lamp
🔌 charger|cable|plug|adapter
🔧 fix|repair|tools|wrench|plumber|leak
🔨 hammer|drill|nails|screws|hardware
🪛 screwdriver
🧯 fire extinguisher
🔑 key|keys|locksmith
🛏️ bed|bedsheet|bedsheets|pillow|pillows|mattress|blanket
🛋️ sofa|couch|furniture
🪑 chair|table|desk
🖼️ frame|picture frame|painting
🕯️ candle|candles
🎁 gift|gifts|present|presents|birthday gift
🎂 birthday|bday
🎉 party|celebration|anniversary
🎄 christmas|xmas|tree
🪔 diwali|diya
💌 card|greeting card|invitation
✉️ letter|post|mail|envelope|stamps
📦 package|parcel|return|returns|amazon|delivery|shipping|box|boxes
🛒 groceries|grocery|shopping|costco|walmart|target|trader joes|whole foods|safeway
💳 pay|payment|bill|bills|credit card|card payment|statement
💵 cash|money|atm|withdraw|venmo|zelle|transfer|rent
🧾 receipt|receipts|invoice|tax|taxes|reimbursement|expense
🏦 bank|deposit|loan|mortgage
📈 invest|investment|stocks|401k|ira
⚡ electricity|electric bill|pg&e|pge|power bill
🔥 gas bill|heater|heating|furnace
🌐 internet|wifi|comcast|xfinity|router
📱 phone|mobile|phone bill|sim|iphone
💻 laptop|computer|macbook|pc
🖨️ printer|print|printing|ink
📺 tv|television|netflix|max|streaming|subscription
🎮 game|games|gaming|playstation|xbox|nintendo|switch
📚 books|book|library|read|reading
📝 notes|write|form|forms|paperwork|application
📄 document|documents|passport|visa|license|id card|ssn
✏️ pen|pens|pencil|pencils|stationery
🗓️ calendar|schedule|plan|planning|book appointment|reservation
📞 call|phone call|ring
📧 email|reply|respond
🏠 house|home|apartment|landlord|lease|move|moving|hoa
🔐 lock|security|alarm
🚗 car|drive|car wash|parking|registration|dmv|smog
⛽ fuel|petrol|gas station|fill gas
🛞 tire|tires|tyre|tyres
🔧 oil change|service car|mechanic
🚌 bus|transit
🚆 train|caltrain|bart
✈️ flight|flights|airport|plane|travel|trip|vacation|holiday|tickets flight
🧳 luggage|suitcase|pack|packing|bag
🏨 hotel|airbnb|booking|cabin
🗺️ map|itinerary|directions
🏖️ beach
⛰️ hike|hiking|mountain|trek|tahoe|ski|snow
⛺ camping|tent
🎿 skiing|ski pass
⛓️ snow chains|chains
🏃 run|running|jog|jogging|marathon
🏋️ gym|workout|exercise|weights|lift
🧘 yoga|meditate|meditation|stretch
🚴 cycle|cycling|bike|bicycle
🏊 swim|swimming|pool
⚽ football|soccer
🏈 american football|nfl
🏀 basketball
🏏 cricket
🎾 tennis
🏸 badminton
🏓 table tennis|ping pong
🏐 volleyball
⛳ golf
🎳 bowling
🎬 movie|movies|cinema|film
🎵 music|concert|song|playlist|spotify
🎤 karaoke
🎨 art|paint|craft|crafts
📷 photo|photos|camera|pictures
💇 haircut|hair|salon|barber
💅 nails|manicure|pedicure
🧖 spa|massage
🙏 temple|puja|pooja|prayer|church|mosque
🍽️ restaurant|dine|dining|eat out|reservation dinner
🧑‍🍳 cook|recipe|meal
☎️ landline
⏰ alarm clock|wake up|reminder|remind
🗳️ vote|voting|ballot
👶 kid|kids|child|children|school
🎒 school bag|backpack
🏫 school fees|class|classes|tuition
💼 work|office|job|interview|meeting
🖥️ monitor|screen
❤️ love|date night|anniversary dinner
`;
  const map = new Map();
  for (const line of RAW.trim().split('\n')) {
    const sp = line.indexOf(' '); if (sp < 0) continue;
    const em = line.slice(0, sp), words = line.slice(sp + 1).split('|');
    for (const w of words) { const k = w.trim().toLowerCase(); if (k && !map.has(k)) map.set(k, em); }
  }
  const phrases = [...map.keys()].filter(k => k.includes(' ')).sort((a, b) => b.length - a.length);
  const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}&\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  const singular = w => w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.endsWith('oes') ? w.slice(0, -2) : w.endsWith('es') && map.has(w.slice(0, -2)) ? w.slice(0, -2) : w.endsWith('s') ? w.slice(0, -1) : w;
  const cache = new Map();
  window.tandemIcon = text => {
    const t = norm(String(text || ''));
    if (cache.has(t)) return cache.get(t);
    let hit = null;
    for (const p of phrases) if ((' ' + t + ' ').includes(' ' + p + ' ')) { hit = map.get(p); break; }
    if (!hit) {
      // skip a leading action word ("book cabin", "buy milk") when a later word names the thing
      const ws = t.split(' '), look = w => map.get(w) || map.get(singular(w)) || null;
      const VERBS = new Set(['book', 'buy', 'get', 'grab', 'order', 'pick', 'take', 'make', 'call', 'pay', 'fix', 'clean', 'send', 'return', 'schedule', 'plan', 'print', 'read', 'check', 'renew', 'cancel', 'water', 'walk', 'wash', 'bring', 'pack', 'drop', 'collect']);
      const hits = ws.map(look);
      const first = hits.findIndex(h => h);
      if (first >= 0) { const later = VERBS.has(ws[first]) ? hits.findIndex((h, i) => h && i > first) : -1; hit = hits[later >= 0 ? later : first]; }
    }
    cache.set(t, hit);
    return hit;
  };
})();
