// src/hooks/useProducts.js
import { useState, useEffect } from 'react';
import * as firebaseService from '../services/firebaseService';
import { showSuccessToast, showErrorAlert, showConfirmAlert } from '../Notifications/NotificationsServices';

export function useProducts(currentUser, currentListId) {
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  useEffect(() => {
    if (!currentUser || !currentListId) {
      setProducts([]);
      setLoadingProducts(false);
      return;
    }

    setLoadingProducts(true);
    const unsubscribe = firebaseService.subscribeToProducts(currentUser.uid, currentListId, (loadedProducts) => {
      setProducts(loadedProducts);
      setLoadingProducts(false);
    });

    return () => unsubscribe();
  }, [currentUser, currentListId]);

  const addProduct = async (productData) => {
    if (!currentUser || !currentListId) return;
    try {
      await firebaseService.addProduct(currentUser.uid, currentListId, productData);
      showSuccessToast(`Agregaste "${productData.nombre}"`);
    } catch (error) {
      console.error("Error al añadir producto:", error);
      showErrorAlert('No se pudo agregar el producto', 'Revisá tu conexión e intentá de nuevo.');
    }
  };

  // `silent`: no toast or alert per product, and errors reach the caller —
  // for bulk edits that report a single result themselves.
  const editProduct = async (firebaseId, productData, { silent = false } = {}) => {
    if (!currentUser || !currentListId) return;
    try {
      await firebaseService.editProduct(currentUser.uid, currentListId, firebaseId, productData);
      if (!silent) showSuccessToast('Producto actualizado');
    } catch (error) {
      if (silent) throw error;
      console.error("Error al actualizar producto:", error);
      showErrorAlert('No se pudo actualizar el producto', 'Revisá tu conexión e intentá de nuevo.');
    }
  };

  // Resolves to whether the product was actually deleted.
  const deleteProduct = async (firebaseId) => {
    if (!currentUser || !currentListId) return false;
    try {
      await firebaseService.deleteProduct(currentUser.uid, currentListId, firebaseId);
      return true;
    } catch (error) {
      console.error("Error al eliminar producto:", error);
      showErrorAlert('No se pudo eliminar el producto', 'Revisá tu conexión e intentá de nuevo.');
      return false;
    }
  };

  const toggleComplete = async (firebaseId) => {
    if (!currentUser || !currentListId) return;
    try {
      const productToUpdate = products.find(p => p.firebaseId === firebaseId);
      if (productToUpdate) {
        await firebaseService.toggleProductComplete(currentUser.uid, currentListId, firebaseId, !productToUpdate.completed);
      }
    } catch (error) {
      console.error("Error al actualizar estado de completado:", error);
      showErrorAlert('No se pudo marcar el producto', 'Revisá tu conexión e intentá de nuevo.');
    }
  };

  const clearAllProducts = async (listName) => {
    if (!currentUser || !currentListId) return;
    const isConfirmed = await showConfirmAlert({
      title: '¿Vaciar la lista?',
      text: `Se van a eliminar todos los productos de "${listName}". No se puede deshacer.`,
      confirmButtonText: 'Sí, vaciar',
      cancelButtonText: 'Cancelar',
    });

    if (isConfirmed) {
      try {
        await firebaseService.clearAllProducts(currentUser.uid, currentListId);
        showSuccessToast('Lista vaciada');
      } catch (error) {
        console.error("Error al vaciar la lista:", error);
        showErrorAlert('No se pudo vaciar la lista', 'Revisá tu conexión e intentá de nuevo.');
      }
    }
  };

  return {
    products,
    loadingProducts,
    addProduct,
    editProduct,
    deleteProduct,
    toggleComplete,
    clearAllProducts,
  };
}
