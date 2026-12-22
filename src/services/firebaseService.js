import { ref, onValue, push, remove, set, update, get } from 'firebase/database';
import { dbRealtime } from '../firebase/config';

// --- List Management ---

export const subscribeToUserLists = (userId, callback) => {
  const userListsRef = ref(dbRealtime, `Users/${userId}/User_Lists`);
  return onValue(userListsRef, (snapshot) => {
    const data = snapshot.val();
    const loadedLists = data ? Object.entries(data).map(([key, value]) => ({
      id: key,
      nameList: value.nameList || 'Lista sin nombre',
      createdAt: value.createdAt || null,
    })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) : [];
    callback(loadedLists);
  }, (error) => {
    console.error("Error al cargar listas del usuario:", error);
    callback([]);
  });
};

export const createList = async (userId, listName) => {
  const userListsRef = ref(dbRealtime, `Users/${userId}/User_Lists`);
  const newListRef = push(userListsRef);
  await set(newListRef, {
    nameList: listName.trim(),
    createdAt: Date.now(),
  });
  return newListRef.key;
};

export const deleteList = (userId, listId) => {
  const listRefToDelete = ref(dbRealtime, `Users/${userId}/User_Lists/${listId}`);
  return remove(listRefToDelete);
};

// Everything is written in a single `set`, so a failure never leaves a
// half-copied list behind.
export const copyListWithoutPrices = async (userId, sourceListId, newListName) => {
  const snapshot = await get(ref(dbRealtime, `Users/${userId}/User_Lists/${sourceListId}/products`));
  const products = {};
  Object.entries(snapshot.val() || {}).forEach(([key, value]) => {
    products[key] = {
      nameProd: value.nameProd ?? '',
      price: 0,
      quantity: value.quantity || 1,
      completed: false,
      // Firebase rejects undefined; null just omits the field.
      category: value.category ?? null,
      icon: value.icon ?? null,
    };
  });

  const newListRef = push(ref(dbRealtime, `Users/${userId}/User_Lists`));
  await set(newListRef, {
    nameList: newListName.trim(),
    createdAt: Date.now(),
    products,
  });
  return newListRef.key;
};

// --- Product Management ---

export const subscribeToProducts = (userId, listId, callback) => {
  const productsRef = ref(dbRealtime, `Users/${userId}/User_Lists/${listId}/products`);
  return onValue(productsRef, (snapshot) => {
    const data = snapshot.val();
    const loadedProducts = data ? Object.entries(data).map(([key, value]) => ({
      firebaseId: key,
      nombre: value.nameProd,
      valor: value.price,
      cantidad: value.quantity,
      category: value.category,
      icon: value.icon,
      completed: value.completed || false,
      precio_original: value.originalPrice || null,
      promo_leyenda: value.promoLegend || null,
      supermercado: value.supermarket || null,
      promo_cantidad: value.promoQuantity || null,
      valor_unitario_base: value.unitPriceBase || null,
    })) : [];
    callback(loadedProducts);
  }, (error) => {
    console.error("Error al cargar productos:", error);
    callback([]);
  });
};

export const addProduct = (userId, listId, productData) => {
  const productsRef = ref(dbRealtime, `Users/${userId}/User_Lists/${listId}/products`);
  return push(productsRef, {
    nameProd: productData.nombre,
    price: parseFloat(productData.valor),
    quantity: parseInt(productData.cantidad),
    completed: false,
    category: productData.category,
    icon: productData.icon,
    originalPrice: productData.precio_original || null,
    promoLegend: productData.promo_leyenda || null,
    supermarket: productData.supermercado || null,
    promoQuantity: productData.promo_cantidad || null,
    unitPriceBase: productData.valor_unitario_base || null,
  });
};

export const editProduct = (userId, listId, productId, productData) => {
  const productRef = ref(dbRealtime, `Users/${userId}/User_Lists/${listId}/products/${productId}`);
  return update(productRef, {
    nameProd: productData.nombre,
    price: parseFloat(productData.valor),
    quantity: parseInt(productData.cantidad),
    category: productData.category,
    icon: productData.icon,
    originalPrice: productData.precio_original || null,
    promoLegend: productData.promo_leyenda || null,
    promoQuantity: productData.promo_cantidad || null,
    unitPriceBase: productData.valor_unitario_base || null,
  });
};

export const deleteProduct = (userId, listId, productId) => {
  const productRef = ref(dbRealtime, `Users/${userId}/User_Lists/${listId}/products/${productId}`);
  return remove(productRef);
};

export const toggleProductComplete = (userId, listId, productId, completed) => {
  const productRef = ref(dbRealtime, `Users/${userId}/User_Lists/${listId}/products/${productId}`);
  return update(productRef, { completed });
};

export const clearAllProducts = (userId, listId) => {
  const productsRef = ref(dbRealtime, `Users/${userId}/User_Lists/${listId}/products`);
  return set(productsRef, null);
};

// --- Categories (shared by every user, read-only from the client) ---

export const subscribeToCategories = (callback) => {
  const categoriesRef = ref(dbRealtime, 'Categories');
  return onValue(categoriesRef, (snapshot) => {
    const data = snapshot.val();
    const loadedCategories = data
      ? Object.values(data).sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
      : [];
    callback(loadedCategories);
  }, (error) => {
    console.error("Error al cargar categorías:", error);
    callback([]);
  });
};
