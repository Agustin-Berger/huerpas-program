import CatalogImport from '../components/CatalogImport'
import { catalogPriceCents, normalizeCode, searchProducts } from '../utils/catalog'
import { moneyInput, parseMoney } from '../utils/trips'
import { useEffect, useState } from 'react'

const EMPTY_FORM = {
  codigo: '',
  descripcion: '',
  precio: '',
}

function Productos({
  productos,
  onAddProduct,
  onCatalogImported,
  onUpdateProduct,
  onDeleteProduct,
  onGoHome,
}) {
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingProductId, setEditingProductId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [notification, setNotification] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const productosFiltrados = searchProducts(productos, search)

  useEffect(() => {
    if (!notification) return undefined

    const timer = window.setTimeout(() => {
      setNotification('')
    }, 2500)

    return () => window.clearTimeout(timer)
  }, [notification])

  function handleChange(event) {
    const { name, value } = event.target

    setForm((currentForm) => ({
      ...currentForm,
      [name]: value,
    }))
  }

  function openNewProductForm() {
    setEditingProductId(null)
    setForm(EMPTY_FORM)
    setShowForm(true)
  }

  function openEditProductForm(producto) {
    setEditingProductId(producto.id)
    const price = catalogPriceCents(producto)

    setForm({
      codigo: String(producto.codigo ?? ''),
      descripcion: producto.descripcion || '',
      precio: price === 0 ? '0' : moneyInput(price),
    })

    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function closeForm() {
    setEditingProductId(null)
    setForm(EMPTY_FORM)
    setShowForm(false)
    setSaveError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return

    const codigo = form.codigo.trim()
    const descripcion = form.descripcion.trim()

    if (!codigo) {
      alert('Ingresá el código del producto.')
      return
    }

    if (!descripcion) {
      alert('Ingresá la descripción del producto.')
      return
    }

    const previous = productos.find(({ id }) => id === editingProductId)
    const codigoDuplicado = normalizeCode(previous?.codigo) !== normalizeCode(codigo) && productos.some(
      (producto) =>
        normalizeCode(producto.codigo) === normalizeCode(codigo) &&
        producto.id !== editingProductId,
    )

    if (codigoDuplicado) {
      alert('Ya existe un producto con ese código.')
      return
    }

    const hasPrice = form.precio.trim() !== ''
    const precioUnitarioCentavos = hasPrice ? parseMoney(form.precio) : null
    if (hasPrice && precioUnitarioCentavos === null) {
      alert('Ingresá un precio válido en pesos, con hasta dos decimales.')
      return
    }

    const productData = {
      ...previous,
      id: editingProductId ?? crypto.randomUUID(),
      codigo,
      descripcion,
      precioUnitarioCentavos,
    }

    setSaving(true)
    setSaveError('')
    try {
      if (editingProductId != null) {
        await onUpdateProduct(productData)
        setNotification('Producto actualizado correctamente')
      } else {
        await onAddProduct(productData)
        setNotification('Producto guardado correctamente')
      }
      closeForm()
    } catch (error) {
      setSaveError(`No se pudo guardar el producto. ${error.message}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="page">
      {notification && (
        <div className="notification" role="status">
          ✓ {notification}
        </div>
      )}

      <header className="page-header">
        <button className="home-button" type="button" onClick={onGoHome}>
          ← Inicio
        </button>

        <h1>Productos</h1>
      </header>

      <div className="page-toolbar">
        <input
          className="search-input"
          type="search"
          placeholder="Buscar por código o descripción"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        {!showForm && (
          <button
            className="add-button"
            type="button"
            onClick={openNewProductForm}
          >
            + Agregar producto
          </button>
        )}
      </div>

      {showForm && (
        <form className="client-form" onSubmit={handleSubmit}>
          <div className="form-heading">
            <h2>
              {editingProductId != null ? 'Editar producto' : 'Agregar producto'}
            </h2>

            <button
              className="close-form-button"
              type="button"
              onClick={closeForm}
              disabled={saving}
              aria-label="Cerrar formulario"
            >
              ×
            </button>
          </div>

          <label>
            Código *
            <input
              name="codigo"
              value={form.codigo}
              onChange={handleChange}
              placeholder="Ejemplo: 430"
              autoFocus
            />
          </label>

          <label>
            Descripción *
            <input
              name="descripcion"
              value={form.descripcion}
              onChange={handleChange}
              placeholder="Ejemplo: Ultra Pum"
            />
          </label>

          <label>
            Precio unitario en pesos (opcional)
            <input
              name="precio"
              inputMode="decimal"
              value={form.precio}
              onChange={handleChange}
              placeholder="Ejemplo: 1.250,50"
            />
          </label>

          {saveError && <p role="alert">{saveError}</p>}
          <button className="save-button" type="submit" disabled={saving}>
            {editingProductId != null ? 'Guardar cambios' : 'Guardar producto'}
          </button>
        </form>
      )}

      <CatalogImport onImported={onCatalogImported} />
      <section className="product-list">
        {productosFiltrados.length === 0 ? (
          <div className="empty-state">
            <span>📦</span>

            <h2>
              {productos.length === 0
                ? 'No hay productos'
                : 'No encontramos resultados'}
            </h2>

            <p>
              {productos.length === 0
                ? 'Agregá el primer producto para comenzar.'
                : 'Probá con otro código o descripción.'}
            </p>
          </div>
        ) : (
          productosFiltrados.map((producto) => (
            <article className="product-card" key={producto.id}>
              <div className="product-information">
                <strong>
                  {producto.codigo} - {producto.descripcion}
                </strong>
              </div>

              <div className="client-actions">
                <button
                  className="edit-button"
                  type="button"
                  onClick={() => openEditProductForm(producto)}
                >
                  Editar
                </button>

                <button
                  className="delete-button"
                  type="button"
                  onClick={() => onDeleteProduct(producto.id)}
                  aria-label={`Eliminar ${producto.descripcion}`}
                >
                  ×
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </main>
  )
}

export default Productos
