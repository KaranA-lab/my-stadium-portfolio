// src/components/ProjectPlaceholder.jsx
// The page you land on after scoring: a short, calm summary of one project
// over its cover image, with a link to the full Figma prototype.
import React from 'react';
import { Link } from 'react-router-dom';
import { glass } from '../utils/glass';

const projectData = {
  1: {
    title: 'Alexander Babu: Ticket Booking Website',
    summary:
      'A magazine-style website for comedian Alexander Babu, where fans explore shows, check tour dates, shop merch and book tickets. I owned the full UI/UX design, finished it in one week, and worked with the developers through the two-month build.',
    tags: ['UI/UX design', 'Designed in 1 week', 'Ticketing and merch'],
    link: 'https://www.figma.com/proto/12dmq58aKv9Hvzq8QVN8MQ/Portfolio?page-id=4%3A9&node-id=10-11901&viewport=29%2C174%2C0.05&t=r6CtQgxpEIa7Cumv-1&scaling=min-zoom&content-scaling=fixed&starting-point-node-id=10%3A11901',
    backgroundImage: '/assets/images/project1bg.jpg',
  },
  2: {
    title: 'RMKV: Wedding Collection',
    summary:
      "A premium home for RMKV's Wedding Revival Collection of bridal silk sarees, with its own identity apart from the main catalogue. A muted, vintage palette and editorial layouts tell the story and craft behind each weave.",
    tags: ['Luxury e-commerce', 'Editorial layouts', 'Responsive'],
    link: 'https://www.figma.com/proto/12dmq58aKv9Hvzq8QVN8MQ/Portfolio?page-id=4%3A9&node-id=251-3978&viewport=29%2C174%2C0.05&t=r6CtQgxpEIa7Cumv-1&scaling=min-zoom&content-scaling=fixed&starting-point-node-id=251%3A3978',
    backgroundImage: '/assets/images/project2bg.jpg',
  },
  3: {
    title: 'Classmate Notebook: E-commerce Website',
    summary:
      'A platform for designing your own Classmate notebook: covers, page styles and bindings. I shaped the UX flow, layouts and micro-interactions, and built the design system that keeps it consistent on desktop and mobile.',
    tags: ['Product customisation', 'Design system', 'Micro-interactions'],
    link: 'https://www.figma.com/proto/12dmq58aKv9Hvzq8QVN8MQ/Portfolio?page-id=4%3A9&node-id=14-14868&viewport=29%2C174%2C0.05&t=r6CtQgxpEIa7Cumv-1&scaling=min-zoom&content-scaling=fixed&starting-point-node-id=14%3A14868&show-proto-sidebar=1',
    backgroundImage: '/assets/images/project3bg.jpg',
  },
  4: {
    title: 'Deepsense Company Website',
    summary:
      "Deepsense's company website, which I owned from concept to prototype as their in-house designer. I pitched three to four distinct directions, each built on a different design idea, and leadership picked one straight away.",
    tags: ['Concept to prototype', '3–4 directions pitched', 'Brand storytelling'],
    link: 'https://www.figma.com/proto/12dmq58aKv9Hvzq8QVN8MQ/Portfolio?page-id=4%3A9&node-id=15-15928&viewport=29%2C174%2C0.05&t=r6CtQgxpEIa7Cumv-1&scaling=min-zoom&content-scaling=fixed&starting-point-node-id=15%3A15928&show-proto-sidebar=1',
    backgroundImage: '/assets/images/project4bg.jpg',
  },
  5: {
    title: 'Naturals Bridal Landing Page',
    summary:
      "A conversion-focused landing page for Naturals' bridal services, designed on a short deadline. A clean, elegant layout guides visitors from bridal offerings and testimonials to booking, and it became a key asset in their campaign.",
    tags: ['Landing page', 'Conversion-focused', 'Fast turnaround'],
    link: 'https://www.figma.com/proto/12dmq58aKv9Hvzq8QVN8MQ/Portfolio?page-id=4%3A9&node-id=9-7744&viewport=29%2C174%2C0.05&t=r6CtQgxpEIa7Cumv-1&scaling=min-zoom&content-scaling=fixed&starting-point-node-id=9%3A7744&show-proto-sidebar=1',
    backgroundImage: '/assets/images/project5bg.jpg',
  },
  6: {
    title: 'MTR Spices Landing Page',
    summary:
      "Landing pages for MTR Foods that celebrate the brand's culinary heritage. As part of the creative team I shaped the layout, user flow and visual direction, from bold spice imagery to discovery tools like the Side Dish Finder.",
    tags: ['Creative team', 'Product discovery', 'Brand heritage'],
    link: 'https://www.figma.com/proto/12dmq58aKv9Hvzq8QVN8MQ/Portfolio?page-id=4%3A9&node-id=251-6401&viewport=29%2C174%2C0.05&t=r6CtQgxpEIa7Cumv-1&scaling=min-zoom&content-scaling=fixed&starting-point-node-id=251%3A6401&show-proto-sidebar=1',
    backgroundImage: '/assets/images/project6bg.jpg',
  },
};

const pill = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '0.75rem 1.5rem',
  borderRadius: '999px',
  fontWeight: 600,
  fontSize: '0.95rem',
  letterSpacing: '0.06em',
  textDecoration: 'none',
};

export default function ProjectPlaceholder({ projectId }) {
  const project = projectData[projectId];

  return (
    <div
      style={{
        // Fills the screen and scrolls on its own (the site body never scrolls).
        position: 'fixed',
        inset: 0,
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        backgroundColor: '#0b0710',
        backgroundImage: project
          ? `linear-gradient(to top, rgba(8,4,14,0.96) 0%, rgba(8,4,14,0.75) 45%, rgba(8,4,14,0.25) 100%), url(${project.backgroundImage})`
          : 'none',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        color: '#fff',
        fontFamily: 'Oswald, sans-serif',
      }}
    >
      <div
        style={{
          minHeight: '100%',
          display: 'flex',
          alignItems: 'flex-end',
          padding: 'clamp(5.5rem, 12vh, 8rem) clamp(1.25rem, 5vw, 4rem) clamp(2rem, 7vh, 4.5rem)',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ maxWidth: 560, animation: 'fadeIn 0.6s ease both' }}>
          <div style={{ fontSize: '0.8rem', letterSpacing: '0.3em', color: '#9fe9ff' }}>
            PROJECT 0{projectId}
          </div>

          <h2 style={{ fontSize: 'clamp(1.9rem, 5vw, 2.8rem)', lineHeight: 1.1, margin: '0.5rem 0 1rem', fontWeight: 700 }}>
            {project ? project.title : 'Coming soon'}
          </h2>

          <p style={{ fontSize: '1.02rem', lineHeight: 1.6, opacity: 0.85, margin: 0 }}>
            {project ? project.summary : 'This project is on its way.'}
          </p>

          {project && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '1.25rem' }}>
              {project.tags.map((tag) => (
                <span
                  key={tag}
                  style={{
                    ...glass,
                    padding: '0.3rem 0.8rem',
                    borderRadius: '999px',
                    fontSize: '0.78rem',
                    letterSpacing: '0.04em',
                    boxShadow: 'none',
                  }}
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1.75rem' }}>
            {project && (
              <a href={project.link} target="_blank" rel="noopener noreferrer" style={{ ...pill, background: '#fff', color: '#120018' }}>
                VIEW PROJECT ↗
              </a>
            )}
            <Link to="/" style={{ ...pill, ...glass, boxShadow: 'none', color: '#fff' }}>
              ← BACK TO STADIUM
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
