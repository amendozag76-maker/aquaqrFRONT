import React, { useState } from 'react';
import Icon from '../../components/AppIcon';

// Sección plegable: se ve solo el encabezado; al tocarlo se despliega su contenido.
export default function Fold({ icon, title, sub, badge, defaultOpen = false, children, className = '' }) {
  const [open, setOpen] = useState(defaultOpen);
  return <section className={`m-surface mt-section m-fold ${open ? 'is-open' : ''} ${className}`}>
    <button type="button" className="m-section-title m-fold-head" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <span className="m-feature-icon"><Icon name={icon} size={20} /></span>
      <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
      {badge}
      <Icon name="ChevronDown" size={22} className="m-fold-chevron" />
    </button>
    {open && <div className="m-fold-body">{children}</div>}
  </section>;
}
