export type Wine = {
  id: string;
  name: string;
  denomination: string | null;
  abv: number | null;
  vintage: number | null;
  winery: string | null;
  color: string | null;
  supplier_id: string | null;
  cost: number | null;
  bottle_price_override: number | null;
  glass_price: number | null;
  grape: string | null;
  on_list: boolean;
  is_new: boolean;
  stock: number;
};

export const WINE_SELECT =
  "id, name, denomination, abv, vintage, winery, color, supplier_id, cost, bottle_price_override, glass_price, grape, on_list, is_new, stock";
