// src/components/ProductList/ProductList.js
import React from 'react';
import ProductItem from '../ProductItem/ProductItem';
import './ProductList.css';

const ProductList = ({ productos, totalCount = 0, busqueda, onEditar, categories = [], groupByCategory = false }) => {

  // `productos` already comes filtered by search and category; `totalCount`
  // tells an empty list apart from filters that match nothing.
  if (productos.length === 0) {
    const isEmptyList = totalCount === 0;
    return (
      <div className="product-list-container">
        <div className="empty-state empty-list-message">
          <span className="empty-icon">{isEmptyList ? '🛒' : '🔍'}</span>
          <p className="empty-title">
            {isEmptyList ? 'Tu lista está vacía' : 'Sin resultados'}
          </p>
          <p className="empty-description">
            {isEmptyList
              ? 'Agregá tu primer producto manualmente o escaneando su código de barras.'
              : busqueda.trim()
                ? `No encontramos productos que coincidan con "${busqueda.trim()}".`
                : 'No tenés productos en esta categoría.'
            }
          </p>
        </div>
      </div>
    );
  }

  if (groupByCategory) {
    // Group products by category ID
    const groupedProducts = {};
    productos.forEach(producto => {
      const catId = producto.category !== undefined && producto.category !== null ? parseInt(producto.category, 10) : 0;
      if (!groupedProducts[catId]) {
        groupedProducts[catId] = [];
      }
      groupedProducts[catId].push(producto);
    });

    return (
      <div className="product-list-container grouped-view">
        {Object.entries(groupedProducts).map(([catIdStr, items]) => {
          const catId = parseInt(catIdStr, 10);
          const categoryObj = categories.find(c => c.id === catId);
          const categoryName = categoryObj ? categoryObj.title : 'Otros';
          const categoryIcon = categoryObj ? categoryObj.icon : '📦';

          return (
            <div key={catId} className="category-group">
              <h2 className="category-group-header">
                <span className="category-group-icon">{categoryIcon}</span>
                <span className="category-group-title">{categoryName}</span>
                <span className="category-group-badge">{items.length}</span>
              </h2>
              <div className="product-cards-wrapper">
                {items.map((producto) => (
                  <ProductItem
                    key={producto.firebaseId}
                    producto={producto}
                    onEditar={onEditar}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="product-list-container">
      <div className="product-cards-wrapper">
        {productos.map((producto) => (
          <ProductItem
            key={producto.firebaseId}
            producto={producto}
            onEditar={onEditar}
          />
        ))}
      </div>
    </div>
  );
};

export default ProductList;