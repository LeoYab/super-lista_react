// src/components/SidebarMenu/SidebarMenu.js
import React, { useEffect, useState } from 'react';
import { LogOut, Sun, Moon, Copy, Trash2 } from 'lucide-react';
import './SidebarMenu.css';
import { useTheme } from '../../hooks/useTheme';
import { showConfirmAlert, showSuccessToast, showErrorAlert, showInputAlert } from '../../Notifications/NotificationsServices';
import { useAuth } from '../../context/AuthContext';
import { useUserListsContext } from '../../context/UserListsContext';

// Importa tus componentes Button e Input
import Button from '../Buttons/Button';
import Input from '../Input/Input';

// Función auxiliar para formatear la fecha
const formatDate = (timestamp) => {
  if (!timestamp) return 'Fecha desconocida';
  return new Date(timestamp).toLocaleDateString('es-AR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
};

const SidebarMenu = () => {
  const { currentUser, logout } = useAuth();
  const { userLists, createList, selectList, currentListId, deleteList, copyList } = useUserListsContext();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const handleEscape = (e) => {
      // With a dialog open on top, Escape belongs to the dialog.
      if (e.key === 'Escape' && !document.body.classList.contains('swal2-shown')) setIsMenuOpen(false);
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isMenuOpen]);

  const handleCreateList = (e) => {
    e.preventDefault();
    if (newListName.trim()) {
      createList(newListName.trim());
      setNewListName('');
      setIsMenuOpen(false); // Cierra el menú al crear una lista
    }
  };

  const handleCopyList = async (listId, listName) => {
    const newListName = await showInputAlert({
      title: 'Copiar lista',
      inputLabel: 'Se copian los productos, sin los precios.',
      inputPlaceholder: 'Ej: Compra semanal',
      inputValue: `Copia de ${listName}`,
      confirmButtonText: 'Copiar',
      cancelButtonText: 'Cancelar'
    });

    if (newListName) {
      await copyList(listId, newListName);
      setIsMenuOpen(false);
    }
  };

  // Función de confirmación para eliminar una lista usando SweetAlert2
  const handleDeleteListConfirm = async (listId, listName) => {
    const isConfirmed = await showConfirmAlert({
      title: '¿Eliminar lista?',
      text: `Se van a eliminar "${listName}" y todos sus productos. No se puede deshacer.`,
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar'
    });

    if (isConfirmed) {
      try {
        await deleteList(listId);
        showSuccessToast(`Eliminaste la lista "${listName}"`);
      } catch (error) {
        console.error("Error al eliminar la lista:", error);
        showErrorAlert('No se pudo eliminar la lista', 'Revisá tu conexión e intentá de nuevo.');
      }
    }
  };

  return (
    <>
      {/* Botón para abrir/cerrar el menú */}
      <Button
        className="menu-toggle-button round"
        onClick={() => setIsMenuOpen(!isMenuOpen)}
        variant="primary"
        title={isMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
        aria-expanded={isMenuOpen}
        aria-controls="sidebar-menu"
      >
        <div className={`hamburger-icon ${isMenuOpen ? 'open' : ''}`}>
          <span></span>
          <span></span>
          <span></span>
        </div>
      </Button>

      {/* Overlay para cerrar el menú al hacer clic fuera de él */}
      {isMenuOpen && <div className="menu-overlay" onClick={() => setIsMenuOpen(false)}></div>}

      {/* El menú lateral en sí. Cerrado queda inerte: ni Tab ni los lectores
          de pantalla entran a lo que está fuera de la vista. */}
      <aside
        id="sidebar-menu"
        className={`sidebar-menu ${isMenuOpen ? 'open' : ''}`}
        aria-label="Menú"
        inert={!isMenuOpen}
      >
        <div className="menu-header">
          <div className="menu-header-top">
            <span className="menu-header-greeting">Bienvenido</span>
            <div className="menu-header-actions">
              <Button
                onClick={toggleTheme}
                variant="ghost"
                size="small"
                title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                icon={theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              />
              {/* Botón de Cerrar Sesión (ahora un componente Button) */}
              <Button
                className="logout-button-menu"
                onClick={logout}
                variant="ghost"
                size="small"
                title="Cerrar sesión"
                icon={<LogOut size={16} />}
              />
            </div>
          </div>
          {currentUser && (
            <p className="user-email-display">{currentUser.email}</p>
          )}
        </div>

        <div className="menu-section">
          <h2>Crear lista</h2>
          <form className="create-list-section" onSubmit={handleCreateList}>
            <Input
              id="newListName"
              name="newListName"
              type="text"
              placeholder="Nombre de la lista"
              aria-label="Nombre de la lista"
              maxLength={60}
              autoComplete="off"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
            />
            <Button type="submit" variant="primary" disabled={!newListName.trim()}>Crear</Button>
          </form>

          <h2>Tus listas</h2>
          <ul className="list-names">
            {userLists.length === 0 ? (
              <li className="no-lists-message">Todavía no tenés listas.</li>
            ) : (
              userLists.map(list => (
                <li
                  key={list.id}
                  className={`list-item ${list.id === currentListId ? 'active' : ''}`}
                >
                  <button
                    type="button"
                    className="list-item-select"
                    aria-current={list.id === currentListId ? 'true' : undefined}
                    onClick={() => {
                      selectList(list.id);
                      setIsMenuOpen(false); // Cierra el menú al seleccionar una lista
                    }}
                  >
                    <span className="list-name">{list.nameList}</span>
                    <span className="list-date">Creada: {formatDate(list.createdAt)}</span>
                  </button>
                  <div className="list-item-actions">
                    <Button
                      className="copy-list-button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopyList(list.id, list.nameList);
                      }}
                      title={`Copiar lista "${list.nameList}" (sin precios)`}
                      variant="ghost"
                      size="small"
                    >
                      <Copy size={15} strokeWidth={2.5} />
                    </Button>
                    <Button
                      className="delete-list-button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteListConfirm(list.id, list.nameList);
                      }}
                      title={`Eliminar lista "${list.nameList}"`}
                      variant="ghost"
                      size="small"
                    >
                      <Trash2 size={15} strokeWidth={2.5} />
                    </Button>
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      </aside>
    </>
  );
};

export default SidebarMenu;