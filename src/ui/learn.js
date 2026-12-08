/**
 * Learn tab: one reference section per method plus the shared warnings.
 *
 * The prose comes from `learnContent.js`; this module only turns it into DOM.
 * The five sections are built once and kept, because `renderLearn` runs on
 * every animation tick — re-rendering paragraphs each step would be waste.
 * A later call just moves the "active method" marker and the jump nav state.
 */

import {
  getAllLearnContent,
  getLearnContent,
  LEARN_SUBSECTIONS,
  LEARN_WARNINGS
} from './learnContent.js';

/**
 * Create one element.
 * @param {string} tag HTML tag
 * @param {string} [className] class names
 * @param {string} [text] text content
 * @returns {HTMLElement} element
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Shared state for the built tab. */
const view = {
  built: false,
  sections: new Map(),
  navLinks: new Map(),
  name: null,
  description: null
};

/**
 * Populate the Learn tab. Safe to call on every render tick.
 * @param {string} methodId canonical method id
 */
export function renderLearn(methodId) {
  const root = document.getElementById('learn-root');
  if (!root) return;

  if (!view.built) {
    build(root);
    view.built = true;
  }

  markActive(methodId);
}

/**
 * Build the whole tab once: header facts, jump nav, five sections, warnings.
 * @param {HTMLElement} root panel container
 */
function build(root) {
  view.name = document.getElementById('learn-name');
  view.description = document.getElementById('learn-description');

  root.append(buildNav(), buildSections(), buildWarnings());
}

/**
 * Build the jump nav that scrolls to each method section.
 * @returns {HTMLElement} nav element
 */
function buildNav() {
  const nav = el('nav', 'learn-nav');
  nav.setAttribute('aria-label', 'Jump to a method');

  for (const lesson of getAllLearnContent()) {
    const link = el('a', 'learn-nav-link', lesson.name);
    link.href = `#learn-${lesson.id}`;
    link.dataset.method = lesson.id;
    nav.append(link);
    view.navLinks.set(lesson.id, link);
  }

  return nav;
}

/**
 * Build the five method sections.
 * @returns {HTMLElement} sections wrapper
 */
function buildSections() {
  const wrap = el('div', 'learn-sections');

  for (const lesson of getAllLearnContent()) {
    const section = buildSection(lesson);
    wrap.append(section);
    view.sections.set(lesson.id, section);
  }

  return wrap;
}

/**
 * Build one method section with all nine subsections.
 * @param {object} lesson composed lesson data
 * @returns {HTMLElement} section element
 */
function buildSection(lesson) {
  const section = el('article', 'learn-card');
  section.id = `learn-${lesson.id}`;
  section.dataset.method = lesson.id;
  section.setAttribute('aria-labelledby', `learn-title-${lesson.id}`);

  const head = el('header', 'learn-card-head');
  const title = el('h3', 'learn-card-title', lesson.name);
  title.id = `learn-title-${lesson.id}`;
  head.append(
    el('p', 'eyebrow', `${lesson.family} · ${lesson.tag}`),
    title,
    el('p', 'learn-card-desc', lesson.description)
  );
  section.append(head);

  // Subsections in the specification's order. Lists and prose are rendered
  // differently, so each key picks its own shape.
  for (const { key, label } of LEARN_SUBSECTIONS) {
    section.append(buildSubsection(lesson, key, label));
  }

  return section;
}

/**
 * Build a single subsection of one method section.
 * @param {object} lesson composed lesson data
 * @param {string} key subsection key
 * @param {string} label subsection heading
 * @returns {HTMLElement} subsection element
 */
function buildSubsection(lesson, key, label) {
  const block = el('section', 'learn-sub');
  block.dataset.subsection = key;
  block.append(el('h4', 'learn-sub-title', label));

  if (key === 'formula') {
    const box = el('div', 'learn-formula');
    box.append(el('code', '', lesson.formula));
    block.append(box, el('p', 'learn-needs', `Needs: ${lesson.needs}`));
  } else if (key === 'applications') {
    block.append(applicationList(lesson.applications));
  } else if (Array.isArray(lesson[key])) {
    block.append(listOf(lesson[key]));
  } else {
    block.append(el('p', 'learn-prose', lesson[key]));
  }

  return block;
}

/**
 * Build a bulleted list.
 * @param {string[]} items list items
 * @returns {HTMLUListElement} list
 */
function listOf(items) {
  const list = el('ul', 'learn-list');
  for (const item of items) list.append(el('li', '', item));
  return list;
}

/**
 * Build the applications list; each entry is a titled science/engineering use.
 * @param {{title: string, text: string}[]} applications application entries
 * @returns {HTMLUListElement} list
 */
function applicationList(applications) {
  const list = el('ul', 'learn-list learn-apps');
  for (const application of applications) {
    const item = el('li', '');
    item.append(
      el('strong', 'learn-app-title', application.title),
      el('span', 'learn-app-text', application.text)
    );
    list.append(item);
  }
  return list;
}

/**
 * Build the shared warnings shown once, under the sections.
 * @returns {HTMLElement} warnings wrapper
 */
function buildWarnings() {
  const wrap = el('div', 'learn-warnings');

  for (const warning of LEARN_WARNINGS) {
    const box = el('p', 'learn-warning');
    box.dataset.warning = warning.key;
    box.append(
      el('strong', '', `${warning.title}. `),
      el('span', '', warning.text)
    );
    wrap.append(box);
  }

  return wrap;
}

/**
 * Mark the current method's section and nav link as active, and refresh the
 * header facts. Everything else is already built.
 * @param {string} methodId canonical method id
 */
function markActive(methodId) {
  const lesson = getLearnContent(methodId);

  if (view.name) view.name.textContent = lesson.name;
  if (view.description) view.description.textContent = lesson.description;

  for (const [id, section] of view.sections) {
    const active = id === lesson.id;
    section.classList.toggle('is-active', active);
    if (active) section.setAttribute('aria-current', 'true');
    else section.removeAttribute('aria-current');
  }

  for (const [id, link] of view.navLinks) {
    const active = id === lesson.id;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
