import * as THREE from 'three';

// Shops as they are found in every street of the valley. All names are plain words, none is a real business.
const SHOPS = [
  ['किराना पसल', 'Kirana Store'], ['चिया नास्ता घर', 'Tea & Snacks'], ['मोमो सेन्टर', 'Momo Center'], ['औषधि पसल', 'Pharmacy'], ['मोबाइल मर्मत', 'Mobile Repair'], ['सुनचाँदी पसल', 'Gold & Silver'],
  ['कपडा पसल', 'Fancy Clothing'], ['जुत्ता घर', 'Shoe House'], ['हार्डवेयर', 'Hardware & Paint'], ['पुस्तक पसल', 'Books & Stationery'], ['ट्राभल्स', 'Tours & Travels'], ['सैलुन', 'Hair Saloon'],
  ['खाजा घर', 'Newari Khaja Ghar'], ['मिठाई पसल', 'Sweets'], ['तरकारी तथा फलफूल', 'Fruit & Vegetables'], ['फोटो स्टुडियो', 'Photo Studio'], ['चस्मा पसल', 'Optical Center'], ['कम्प्युटर', 'Computer & Printing'],
  ['हिमाल कफी', 'Himal Coffee'], ['टेलर्स', 'Tailors'], ['बेकरी', 'Bakery Café'], ['ट्रेकिङ सामान', 'Trekking Gear'], ['पश्मिना', 'Pashmina & Handicraft'], ['दाल भात', 'Daal Bhat'],
  ['साइकल पसल', 'Cycle House'], ['लज', 'Lodge & Restaurant'], ['घडी मर्मत', 'Watch Repair'], ['भाँडा पसल', 'Kitchen Store'], ['मोटरसाइकल वर्कसप', 'Bike Workshop'], ['धूप तथा पूजा सामग्री', 'Puja Items'],
  ['थाङ्का कला', 'Thangka Art'], ['कुखुरा पसल', 'Fresh House'], ['फर्निचर', 'Furniture'], ['छाता तथा झोला', 'Bags & Umbrellas'], ['संगीत पसल', 'Music Store'], ['दन्त क्लिनिक', 'Dental Clinic'],
  ['भाषा कक्षा', 'Language Class'], ['सहकारी', 'Saving Co-operative'], ['फूल पसल', 'Flower Shop'], ['इलेक्ट्रिक', 'Electric House'], ['दूध डेरी', 'Milk Dairy'], ['पुतली घर', 'Handmade Dolls'],
  ['ढुङ्गा कला', 'Stone Carving'], ['लोकल पसल', 'Local Liquor & Snacks'], ['कागज पसल', 'Nepali Paper'], ['खेलकुद', 'Sports House'], ['मसला पसल', 'Spices'], ['लुगा धुने', 'Laundry'],
];
const FIELDS = [['#a3141b', '#fff4d6'], ['#12408c', '#ffffff'], ['#0d6b3d', '#fff6c8'], ['#f2b61d', '#8a1016'], ['#f4f1e6', '#a3141b'], ['#e9541d', '#ffffff'], ['#f4f1e6', '#12408c'], ['#5a1a66', '#ffe9a8'], ['#0b7fa5', '#ffffff'], ['#1c1c1e', '#f2c43c']];
export const SIGN_ROWS = 12, SIGN_COLUMNS = 4, SIGN_TALL = 8;

/** One picture with all shop signs: 4 x 12 wide ones, below them 8 upright ones. */
export async function drawSigns() {
  await Promise.all([document.fonts.load('600 60px Mukta', 'पसल'), document.fonts.load('600 40px Khand', 'Shop')]).catch(() => {});
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
  canvas.width = canvas.height = 2048;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const fit = (text, font, size, width) => { do c.font = font.replace('$', size); while (c.measureText(text).width > width && (size -= 3) > 12); };
  SHOPS.forEach(([ne, en], i) => {
    const w = 512, h = 128, x = (i % SIGN_COLUMNS) * w, y = Math.floor(i / SIGN_COLUMNS) * h, [field, ink] = FIELDS[(i * 7 + (i >> 2)) % FIELDS.length];
    c.fillStyle = field; c.fillRect(x, y, w, h);
    c.strokeStyle = ink; c.globalAlpha = 0.75; c.lineWidth = 3; c.strokeRect(x + 7, y + 7, w - 14, h - 14); c.globalAlpha = 1;
    c.fillStyle = ink;
    fit(ne, '600 $px Mukta', 66, 440); c.fillText(ne, x + w / 2, y + 52);
    fit(en, '600 $px Khand', 32, 440); c.fillText(en, x + w / 2, y + 100);
  });
  for (let i = 0; i < SIGN_TALL; i++) {
    const [ne, en] = SHOPS[(i * 5 + 1) % SHOPS.length], x = i * 256, y = 1536, w = 256, h = 512, [field, ink] = FIELDS[(i * 3 + 2) % FIELDS.length];
    c.fillStyle = field; c.fillRect(x, y, w, h); c.fillStyle = ink; c.fillRect(x + 14, y + h - 120, w - 28, 4);
    ne.split(' ').slice(0, 3).forEach((word, k, all) => { fit(word, '600 $px Mukta', 92, 224); c.fillText(word, x + w / 2, y + 205 + (k - (all.length - 1) / 2) * 100); });
    fit(en, '600 $px Khand', 44, 224); c.fillText(en, x + w / 2, y + h - 66);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.flipY = false;
  return map;
}
