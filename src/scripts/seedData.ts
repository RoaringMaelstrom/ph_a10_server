import type { ListingCondition } from "../config/collections.js"

/** Demo content. Photos: dummyjson.com product images, copied to Cloudinary. */

export const CATEGORIES: { name: string; description: string; photo: string }[] =
  [
    { name: "Mobile Phones", description: "Smartphones from every brand, checked and ready to use.", photo: "smartphones/iphone-13-pro" },
    { name: "Laptops & Tablets", description: "Work, study and play: laptops and tablets.", photo: "laptops/huawei-matebook-x-pro" },
    { name: "Gadgets & Audio", description: "Earphones, smart speakers and wearables.", photo: "mobile-accessories/apple-airpods" },
    { name: "Furniture", description: "Beds, sofas, chairs and tables for the home.", photo: "furniture/annibale-colombo-sofa" },
    { name: "Home & Kitchen", description: "Appliances, cookware and decoration.", photo: "kitchen-accessories/microwave-oven" },
    { name: "Fashion", description: "Shoes, watches and clothing.", photo: "mens-shoes/puma-future-rider-trainers" },
    { name: "Sports", description: "Cricket, football and racket gear.", photo: "sports-accessories/cricket-bat" },
    { name: "Vehicles", description: "Motorcycles and scooters.", photo: "motorcycle/scooter-motorcycle" },
  ]

export type SeedItem = {
  title: string
  /** Index into CATEGORIES. */
  category: number
  price: number
  condition: ListingCondition
  location: string
  photo: string
  about: string
}

const item = (
  category: number,
  title: string,
  price: number,
  condition: ListingCondition,
  location: string,
  photo: string,
  about: string
): SeedItem => ({ category, title, price, condition, location, photo, about })

export const ITEMS: SeedItem[] = [
  item(0, "iPhone X 64GB Space Grey", 24500, "used", "Dhanmondi, Dhaka", "smartphones/iphone-x", "Battery health is 82%. Face ID and both cameras work. Light scratches on the frame."),
  item(0, "iPhone 13 Pro 128GB", 78000, "like-new", "Gulshan, Dhaka", "smartphones/iphone-13-pro", "Used for eight months with a case and glass from day one. Box and cable included."),
  item(0, "Samsung Galaxy S10 8/128GB", 21500, "used", "Agrabad, Chattogram", "smartphones/samsung-galaxy-s10", "Official set. No screen burn. The back glass has one hairline mark near the camera."),
  item(0, "Oppo F19 Pro+ 5G", 18900, "used", "Zindabazar, Sylhet", "smartphones/oppo-f19-pro-plus", "Fast charger included. Works on all operators. Selling because I upgraded."),
  item(0, "Realme XT 8/128GB", 12500, "refurbished", "Mirpur, Dhaka", "smartphones/realme-xt", "New battery and charging port fitted last month. Fully tested."),
  item(0, "Vivo V9 Youth 4/32GB", 7800, "used", "Boalia, Rajshahi", "smartphones/vivo-v9", "Good second phone. Speaker is a little quiet, everything else is fine."),
  item(1, "MacBook Pro 14-inch M1 Pro", 168000, "like-new", "Banani, Dhaka", "laptops/apple-macbook-pro-14-inch-space-grey", "16GB memory, 512GB storage, 64 battery cycles. Original charger and box."),
  item(1, "Huawei MateBook X Pro i7", 82000, "used", "Uttara, Dhaka", "laptops/huawei-matebook-x-pro", "16GB memory and 512GB SSD. The touch screen is spotless. About six hours of battery."),
  item(1, "Lenovo Yoga 920 2-in-1", 54000, "refurbished", "Khulshi, Chattogram", "laptops/lenovo-yoga-920", "New keyboard and fresh Windows install. The pen is included."),
  item(1, "Dell XPS 13 9300 Core i5", 72500, "used", "Sonadanga, Khulna", "laptops/new-dell-xps-13-9300-laptop", "8GB memory, 256GB SSD. Small dent on one corner, no effect on use."),
  item(1, "iPad Mini 2021 64GB Starlight", 47000, "like-new", "Bashundhara, Dhaka", "tablets/ipad-mini-2021-starlight", "Wi-Fi model used only for reading. Comes with a folio case."),
  item(1, "Samsung Galaxy Tab S8+ 128GB", 61000, "used", "Kandirpar, Cumilla", "tablets/samsung-galaxy-tab-s8-plus-grey", "S Pen and keyboard cover included. Screen protector has a scratch, the screen does not."),
  item(2, "Apple AirPods 2nd generation", 8500, "used", "Mohammadpur, Dhaka", "mobile-accessories/apple-airpods", "Cleaned and with new tips on the case hinge. About three hours per charge."),
  item(2, "Amazon Echo Plus smart speaker", 9200, "like-new", "Nasirabad, Chattogram", "mobile-accessories/amazon-echo-plus", "Opened to test and used twice. Power adapter included."),
  item(2, "Apple Watch Series 4 Gold 40mm", 16500, "used", "Gulshan, Dhaka", "mobile-accessories/apple-watch-series-4-gold", "Battery health is 85%. Two straps and a charger included."),
  item(2, "Beats Flex wireless earphones", 4200, "new", "Uttara, Dhaka", "mobile-accessories/beats-flex-wireless-earphones", "Sealed box. I received two as gifts and only need one."),
  item(3, "Solid wood king size bed", 38000, "used", "Dhanmondi, Dhaka", "furniture/annibale-colombo-bed", "Mattress not included. Comes apart for moving. A few marks on the headboard."),
  item(3, "Three-seat fabric sofa", 29500, "like-new", "Bashundhara, Dhaka", "furniture/annibale-colombo-sofa", "Bought last year for a guest room that we rarely used. Covers were just cleaned."),
  item(3, "Bedside table in African cherry", 5500, "used", "Shibganj, Sylhet", "furniture/bedside-table-african-cherry", "One drawer and one shelf. Sturdy, with a water ring on top."),
  item(3, "Knoll style conference chair", 14000, "refurbished", "Motijheel, Dhaka", "furniture/knoll-saarinen-executive-conference-chair", "New fabric and foam. Two are available as separate listings on request."),
  item(4, "Microwave oven 23 litres", 7500, "used", "Mirpur, Dhaka", "kitchen-accessories/microwave-oven", "Heats well and the turntable is intact. The door has light wear."),
  item(4, "Boxed blender with two jars", 3200, "new", "Halishahar, Chattogram", "kitchen-accessories/boxed-blender", "Never used, still in its box with the warranty card."),
  item(4, "Single burner electric stove", 1900, "used", "Rupsha, Khulna", "kitchen-accessories/electric-stove", "Ideal for a hostel room. The cable was replaced this year."),
  item(4, "Carbon steel wok 32cm", 1200, "like-new", "Mohammadpur, Dhaka", "kitchen-accessories/carbon-steel-wok", "Seasoned and used a handful of times. Too big for our stove."),
  item(4, "Bedside table lamp", 1500, "used", "Boalia, Rajshahi", "home-decoration/table-lamp", "Warm light, LED bulb included. The shade has no tears."),
  item(4, "Hanging decoration swing", 2800, "like-new", "Banani, Dhaka", "home-decoration/decoration-swing", "Indoor decoration for a balcony or living room. Hooks included."),
  item(5, "Nike Air Jordan 1 Red and Black", 11500, "used", "Dhanmondi, Dhaka", "mens-shoes/nike-air-jordan-1-red-and-black", "Size 42. Worn about ten times, soles are in good shape."),
  item(5, "Puma Future Rider trainers", 4800, "like-new", "GEC Circle, Chattogram", "mens-shoes/puma-future-rider-trainers", "Size 41. Worn once indoors, the size was wrong for me."),
  item(5, "Longines Master Collection watch", 95000, "used", "Gulshan, Dhaka", "mens-watches/longines-master-collection", "Automatic, serviced in March. Papers and an extra leather strap included."),
  item(5, "Brown leather belt watch", 2500, "used", "Kotwali, Barishal", "mens-watches/brown-leather-belt-watch", "New battery. The strap has softened nicely with use."),
  item(5, "Men's check shirt size L", 750, "like-new", "Mirpur, Dhaka", "mens-shirts/men-check-shirt", "Cotton, washed twice. No fading or loose threads."),
  item(6, "English willow cricket bat", 6500, "used", "Shahbagh, Dhaka", "sports-accessories/cricket-bat", "Full size, knocked in and oiled. Small crack at the toe has been repaired."),
  item(6, "Tennis racket with cover", 3400, "used", "Khulshi, Chattogram", "sports-accessories/tennis-racket", "Restrung this summer. Grip size 3."),
  item(6, "Match football size 5", 1100, "new", "Zindabazar, Sylhet", "sports-accessories/football", "Unused, still with its tag. Pump not included."),
  item(6, "Cricket helmet adult size", 2200, "used", "Mirpur, Dhaka", "sports-accessories/cricket-helmet", "Steel grille with no dents. The inner padding was washed."),
  item(7, "150cc commuter motorcycle 2021", 145000, "used", "Uttara, Dhaka", "motorcycle/generic-motorcycle", "18,000 km, single owner, papers up to date. New rear tyre."),
  item(7, "Classic scooter 125cc", 98000, "refurbished", "Agrabad, Chattogram", "motorcycle/scooter-motorcycle", "Engine rebuilt and repainted. Registration is valid for two more years."),
  item(7, "Kawasaki Z800 sport bike", 720000, "used", "Bashundhara, Dhaka", "motorcycle/kawasaki-z800", "Garage kept, 9,500 km. Service book is available to look at."),
]

export const REVIEWS = [
  { rating: 5, comment: "Exactly as described and packed with care. It arrived in two days and works perfectly." },
  { rating: 5, comment: "The seller answered every question before I paid. The item looks almost new. Very happy." },
  { rating: 4, comment: "Good condition for the price. Delivery took a day longer than planned, but no complaints." },
  { rating: 4, comment: "Honest description, even the small scratch was mentioned. I would buy from this shop again." },
  { rating: 3, comment: "Works fine, though the charger was missing at first. It was sent the next day." },
]
