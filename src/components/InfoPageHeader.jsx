import { Link } from "react-router-dom";

export default function InfoPageHeader({ title, description, eyebrow, image, imageAlt = "" }) {
  return (
    <section className={`info-page-header${image ? " info-page-header-photo" : ""}`}>
      <div className="container info-page-header-inner">
        <div>
          <nav className="public-breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link><span aria-hidden="true">/</span><span>{eyebrow || title}</span>
          </nav>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {image && <img src={image} alt={imageAlt} />}
      </div>
    </section>
  );
}
