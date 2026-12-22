// src/components/ProductForm/ProductForm.js
import React, { useState, useEffect, useRef } from 'react';
import { ScanBarcode, Check, Minus, Plus } from 'lucide-react';

import './ProductForm.css';
import '../CategoryFilter/CategoryFilter.css';
import Input from '../Input/Input';
import Button from '../Buttons/Button';
import { CIRCLE_COLORS } from '../CategoryFilter/CategoryFilter';

// Respaldo por si no hay categorías cargadas. Vive fuera del componente para
// que su referencia sea estable entre renders.
const FALLBACK_CATEGORY = { id: 0, title: 'Otros', icon: '🛍️' };

const formatARS = (value) => Number(value || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

const ProductForm = ({ editandoId, productoAEditar, onAgregar, onEditar, onCancelar, categories = [], onScan, lastCategoryId }) => {

  // Buscamos la categoría guardada anteriormente, o 'Otros' o la primera categoría si existe.
  // Si 'categories' está vacío, 'find' devolverá undefined.
  const lastCategory = lastCategoryId !== undefined && lastCategoryId !== null ? categories.find(cat => cat.id === lastCategoryId) : null;
  const otrosCategory = categories.find(cat => cat.title === 'Otros');
  const initialDefaultCategory = lastCategory || otrosCategory || categories[0] || FALLBACK_CATEGORY;

  const [productData, setProductData] = useState({
    nombre: '',
    valor: '0',
    cantidad: '1',
    category: initialDefaultCategory.id, // Usamos la categoría inicial para el estado.
    icon: initialDefaultCategory.icon,
    precio_original: null,
    promo_leyenda: null,
    promo_cantidad: null,        // { min: 2, descuento: 50, leyenda: '2do al 50%' }
    valor_unitario_base: null    // Precio unitario original sin descuento por cantidad
  });
  const [error, setError] = useState('');
  const nameInputRef = useRef(null);

  // Al abrir para agregar a mano, el foco va directo al nombre. Al editar (o
  // tras un escaneo) no, para no abrir el teclado sobre datos ya cargados.
  useEffect(() => {
    if (!productoAEditar) nameInputRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categoryScrollRef = useRef(null);

  // Scroll automatico al chip de la categoria seleccionada/activa
  useEffect(() => {
    if (categoryScrollRef.current) {
      const timer = setTimeout(() => {
        const activeChip = categoryScrollRef.current.querySelector('.category-circle-item.active');
        if (activeChip) {
          activeChip.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
            inline: 'center'
          });
        }
      }, 100); // Pequeño delay para asegurar que el DOM se renderizó con la clase active
      return () => clearTimeout(timer);
    }
  }, [productData.category]);


  // Efecto para inicializar o resetear el formulario.
  useEffect(() => {
    if (productoAEditar) {
      const loadedCategory = typeof productoAEditar.category === 'string'
        ? parseInt(productoAEditar.category, 10)
        : productoAEditar.category;

      const baseValor = productoAEditar.valor_unitario_base || productoAEditar.valor;
      setProductData({
        nombre: productoAEditar.nombre || '',
        valor: String(productoAEditar.valor ?? 0),
        cantidad: String(productoAEditar.cantidad ?? 1),
        // 0 es "Otros", una categoría válida: no usar ||
        category: loadedCategory ?? initialDefaultCategory.id,
        icon: productoAEditar.icon || initialDefaultCategory.icon,
        precio_original: productoAEditar.precio_original || null,
        promo_leyenda: productoAEditar.promo_leyenda || null,
        promo_cantidad: productoAEditar.promo_cantidad || null,
        valor_unitario_base: parseFloat(baseValor) || null
      });
    } else {
      // Si no estamos editando, reiniciamos el formulario a sus valores por defecto
      // usando la categoría inicial que ya está garantizada como válida.
      setProductData({
        nombre: '',
        valor: '0',
        cantidad: '1',
        category: initialDefaultCategory.id,
        icon: initialDefaultCategory.icon,
        precio_original: null,
        promo_leyenda: null,
        promo_cantidad: null,
        valor_unitario_base: null
      });
      setError('');
    }
    // Solo al cambiar de producto: si dependiera de la categoría por defecto,
    // cualquier cambio en la lista de categorías (p. ej. cuando el GPS detecta
    // otro supermercado) borraría lo que el usuario ya escribió.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editandoId, productoAEditar]);


  const handleChange = (e) => {
    const { name, value } = e.target;
    setProductData(prev => {
      let updated = { ...prev, [name]: value };
      if (name === 'cantidad') {
        const qtyVal = parseInt(value, 10);
        if (!isNaN(qtyVal) && qtyVal >= 1) {
          updated.valor = updateValorWithPromo(qtyVal, prev);
        }
      }
      return updated;
    });
  };

  /**
   * Calcula el precio promedio por unidad cuando hay una promo de cantidad.
   * Ej: "2do al 50%" con precio base $2609 y qty=2:
   *   Unidad 1: $2609, Unidad 2: $1304.50 → Promedio: $1956.75
   */
  const calcularPrecioConPromo = (qty, basePrice, promoCantidad) => {
    if (!promoCantidad || !basePrice || qty < 1) return basePrice;
    const { min, descuento } = promoCantidad;
    if (qty < min) return basePrice; // No alcanza el mínimo

    // Cada grupo de 'min' unidades: (min-1) a precio completo + 1 con descuento
    const fullPriceUnits = min - 1; // ej: 1 a precio completo
    const discountedUnits = 1;       // ej: 1 con descuento
    const groupSize = fullPriceUnits + discountedUnits;
    const groupTotal = (fullPriceUnits * basePrice) + (discountedUnits * basePrice * (1 - descuento / 100));

    const fullGroups = Math.floor(qty / groupSize);
    const remainder = qty % groupSize;

    const total = (fullGroups * groupTotal) + (remainder * basePrice);
    return Math.round((total / qty) * 100) / 100; // Promedio por unidad, redondeado a 2 decimales
  };

  const updateValorWithPromo = (newQty, prev) => {
    if (prev.promo_cantidad && prev.valor_unitario_base) {
      const newValor = calcularPrecioConPromo(newQty, prev.valor_unitario_base, prev.promo_cantidad);
      return newValor.toString();
    }
    return prev.valor;
  };

  const handleIncrement = () => {
    setProductData(prev => {
      const newQty = parseInt(prev.cantidad || 0, 10) + 1;
      return {
        ...prev,
        cantidad: newQty.toString(),
        valor: updateValorWithPromo(newQty, prev)
      };
    });
  };

  const handleDecrement = () => {
    setProductData(prev => {
      const current = parseInt(prev.cantidad || 0, 10);
      if (current <= 1) return prev;
      const newQty = current - 1;
      return {
        ...prev,
        cantidad: newQty.toString(),
        valor: updateValorWithPromo(newQty, prev)
      };
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    if (!productData.nombre.trim() || (productData.valor === '' || productData.valor === null || productData.valor === undefined) || !productData.cantidad || productData.category === undefined || !productData.icon) {
      setError('Completá todos los campos.');
      return;
    }
    setError('');

    const parsedValor = parseFloat(productData.valor);
    const parsedCantidad = parseInt(productData.cantidad, 10);

    if (isNaN(parsedValor) || parsedValor < 0) {
      setError('El precio tiene que ser 0 o más.');
      return;
    }
    if (isNaN(parsedCantidad) || parsedCantidad < 1) {
      setError('La cantidad tiene que ser 1 o más.');
      return;
    }

    const dataToSubmit = {
      nombre: productData.nombre.trim(),
      valor: parsedValor,
      cantidad: parsedCantidad,
      category: productData.category,
      icon: productData.icon,
      precio_original: productData.precio_original,
      promo_leyenda: productData.promo_leyenda,
      promo_cantidad: productData.promo_cantidad || null,
      valor_unitario_base: productData.valor_unitario_base || parsedValor
    };

    if (editandoId) {
      onEditar(editandoId, dataToSubmit);
    } else {
      onAgregar(dataToSubmit);
    }

    // Reinicia el formulario al estado inicial después de enviar
    setProductData({
      nombre: '',
      valor: '0',
      cantidad: '1',
      category: initialDefaultCategory.id,
      icon: initialDefaultCategory.icon,
      precio_original: null,
      promo_leyenda: null,
      promo_cantidad: null,
      valor_unitario_base: null
    });
  };

  return (
    <div className="product-form-container" role="dialog" aria-labelledby="product-form-title">
      <h2 id="product-form-title">{editandoId ? 'Editar producto' : 'Agregar producto'}</h2>

      {error && <p className="form-error" role="alert">{error}</p>}
      <form onSubmit={handleSubmit} noValidate>
        <Input
          ref={nameInputRef}
          label="Nombre"
          id="nombre"
          name="nombre"
          value={productData.nombre}
          onChange={handleChange}
          placeholder="Ej: Leche, pan, arroz"
          maxLength={100}
          autoComplete="off"
          required
        />

        <Input
          label="Precio por unidad ($)"
          id="valor"
          name="valor"
          type="number"
          inputMode="decimal"
          value={productData.valor}
          onChange={handleChange}
          onFocus={(e) => {
            const valStr = String(productData.valor);
            if (valStr === '0' || parseFloat(valStr) === 0) {
              setProductData(prev => ({ ...prev, valor: '' }));
            }
          }}
          onBlur={(e) => {
            const valStr = String(productData.valor || '');
            if (valStr.trim() === '') {
              setProductData(prev => ({ ...prev, valor: '0' }));
            }
          }}
          placeholder="Ej: 1500"
          step="0.01"
          min="0"
          required
        />

        {((productData.precio_original && parseFloat(productData.precio_original) > parseFloat(productData.valor || 0)) || productData.promo_leyenda || productData.promo_cantidad) && (
          <div className="promo-info-badge">
            {productData.precio_original && parseFloat(productData.precio_original) > parseFloat(productData.valor || 0) && (
              <div>
                Precio de lista: <s>{formatARS(productData.precio_original)}</s>{' '}
                <strong>Ahorrás {formatARS(productData.precio_original - (parseFloat(productData.valor) || 0))}</strong>
              </div>
            )}
            {productData.promo_leyenda && (
              <div>
                Promo: <strong>{productData.promo_leyenda}</strong>
              </div>
            )}
            {productData.promo_cantidad && (
              <div>
                <strong>{productData.promo_cantidad.leyenda}:</strong>{' '}
                {parseInt(productData.cantidad || 0, 10) >= productData.promo_cantidad.min
                  ? `descuento aplicado, ${formatARS(productData.valor)} por unidad`
                  : `llevando ${productData.promo_cantidad.min} unidades`}
              </div>
            )}
          </div>
        )}

        <div className="input-group">
          <label htmlFor="cantidad">Cantidad</label>
          <div className="quantity-controls">
            <button type="button" onClick={handleDecrement} className="qty-btn" aria-label="Disminuir cantidad" disabled={parseInt(productData.cantidad, 10) <= 1}><Minus size={18} strokeWidth={2.5} /></button>
            <input
              id="cantidad"
              name="cantidad"
              type="number"
              inputMode="numeric"
              value={productData.cantidad}
              onChange={handleChange}
              min="1"
              required
              className="input-field qty-input"
            />
            <button type="button" onClick={handleIncrement} className="qty-btn" aria-label="Aumentar cantidad"><Plus size={18} strokeWidth={2.5} /></button>
          </div>
        </div>

        <div className="input-group category-section">
          <span className="category-section-label" id="category-picker-label">Categoría</span>
          <div className="category-scroll-container" role="group" aria-labelledby="category-picker-label" ref={categoryScrollRef}>
            {categories.map((cat, index) => (
              <button
                key={cat.id}
                type="button"
                title={cat.title}
                aria-pressed={productData.category === cat.id}
                className={`category-circle-item ${CIRCLE_COLORS[index % CIRCLE_COLORS.length]} ${productData.category === cat.id ? 'active' : ''}`}
                onClick={() => {
                  setProductData(prev => ({
                    ...prev,
                    category: cat.id,
                    icon: cat.icons?.[0] || cat.icon
                  }));
                }}
              >
                <span className="category-icon-circle category-icon-emoji">{cat.icon}</span>
                <span className="category-circle-label">{cat.title}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onCancelar}>
            Cancelar
          </Button>
          <Button type="button" variant="secondary" onClick={onScan} icon={<ScanBarcode size={18} />}>
            Escanear
          </Button>
          <Button type="submit" variant="primary" icon={<Check size={18} />}>
            {editandoId ? 'Guardar' : 'Agregar'}
          </Button>
        </div>
      </form>
    </div>
  );
};

export default ProductForm;