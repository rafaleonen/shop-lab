export const POPULAR_PRODUCTS_KEY = "products:popular";

export const PRODUCT_TTL_SECONDS = 60 * 30; // 30min
export const productCacheKey = (id: number) => `product:${id}`; // Key product:id

export const CART_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 dias, renovado a cada alteração
export const cartKey = (userId: number) => `cart:${userId}`;
