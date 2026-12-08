/**
 * Phase 8 educational-content tests.
 *
 * The Learn tab's prose lives in a DOM-free module so completeness and wording
 * can be checked under Node.js. These tests assert the specification's shape:
 * nine subsections per method, named science/engineering applications, and
 * both required warnings.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getAllLearnContent,
  getLearnContent,
  LEARN_SUBSECTIONS,
  LEARN_WARNINGS
} from '../src/ui/learnContent.js';
import { METHODS } from '../src/ui/methods.js';

/** Subsection keys the specification requires, in order. */
const REQUIRED_KEYS = [
  'foundation',
  'formula',
  'geometry',
  'assumptions',
  'advantages',
  'limitations',
  'failures',
  'order',
  'applications'
];

test('the subsection contract matches the specification order', () => {
  assert.deepEqual(
    LEARN_SUBSECTIONS.map((entry) => entry.key),
    REQUIRED_KEYS
  );
  for (const entry of LEARN_SUBSECTIONS) {
    assert.ok(entry.label.length > 0, `${entry.key} needs a label`);
  }
});

/** Subsection keys that hold a single prose paragraph. */
const TEXT_KEYS = ['formula', 'foundation', 'geometry', 'order', 'needs'];

/** Subsection keys that hold a list of bullet strings. */
const LIST_KEYS = ['assumptions', 'advantages', 'limitations', 'failures'];

test('every catalogue method has a complete lesson', () => {
  const lessons = getAllLearnContent();

  assert.equal(lessons.length, METHODS.length, 'one lesson per method');
  assert.deepEqual(
    lessons.map((lesson) => lesson.id),
    METHODS.map((method) => method.id),
    'lessons follow catalogue order'
  );

  for (const lesson of lessons) {
    assert.ok(lesson.name.length > 0, `${lesson.id} needs a display name`);
    assert.ok(lesson.family.length > 0, `${lesson.id} needs a family label`);
    assert.ok(
      lesson.description.trim().length > 40,
      `${lesson.id}.description is too short to be useful`
    );

    for (const key of TEXT_KEYS) {
      assert.equal(typeof lesson[key], 'string', `${lesson.id}.${key} should be text`);
      assert.ok(lesson[key].trim().length > 20, `${lesson.id}.${key} is too short to be useful`);
    }

    for (const key of LIST_KEYS) {
      assert.ok(Array.isArray(lesson[key]), `${lesson.id}.${key} should be a list`);
      assert.ok(lesson[key].length >= 3, `${lesson.id}.${key} needs at least 3 items`);
      for (const item of lesson[key]) {
        assert.equal(typeof item, 'string', `${lesson.id}.${key} items are text`);
        assert.ok(item.trim().length > 10, `${lesson.id}.${key} item is too short`);
      }
    }

    assert.ok(Array.isArray(lesson.applications), `${lesson.id}.applications should be a list`);
  }
});

test('each method names one or two science or engineering applications', () => {
  for (const lesson of getAllLearnContent()) {
    assert.ok(
      lesson.applications.length >= 1 && lesson.applications.length <= 2,
      `${lesson.id} must have 1-2 applications, found ${lesson.applications.length}`
    );

    for (const application of lesson.applications) {
      assert.equal(typeof application.title, 'string', `${lesson.id} application needs a title`);
      assert.equal(typeof application.text, 'string', `${lesson.id} application needs text`);
      assert.ok(application.title.trim().length > 3, `${lesson.id} application title too short`);
      assert.ok(application.text.trim().length > 40, `${lesson.id} application text too short`);
    }
  }
});

test('the catalogue covers the specification’s named application domains', () => {
  const corpus = getAllLearnContent()
    .flatMap((lesson) => lesson.applications)
    .map((application) => `${application.title} ${application.text}`)
    .join('\n')
    .toLowerCase();

  // Named examples from the specification, checked as domain keywords.
  assert.match(corpus, /colebrook/, 'Colebrook friction factor should appear');
  assert.match(corpus, /kepler/, 'Kepler equation should appear');
  assert.match(corpus, /internal rate of return|irr\b/, 'IRR in finance should appear');
  assert.match(corpus, /chemical equilibrium/, 'chemical equilibrium should appear');
});

test('both required warnings are present and say the required things', () => {
  assert.equal(LEARN_WARNINGS.length, 2);

  const continuity = LEARN_WARNINGS.find((warning) => warning.key === 'continuity');
  const nonConvergence = LEARN_WARNINGS.find((warning) => warning.key === 'non-convergence');

  assert.ok(continuity, 'the continuity warning is required');
  assert.ok(nonConvergence, 'the non-convergence warning is required');

  // A sign change across a discontinuity does NOT guarantee a root.
  assert.match(continuity.text, /sign change across a discontinuity does NOT guarantee a root/i);
  assert.match(continuity.text, /1\/x/, 'the warning should use the canonical counterexample');

  // Failure to converge is not proof that no real root exists.
  assert.match(nonConvergence.text, /Failure to converge is not proof that no real root exists/i);
  assert.match(nonConvergence.text, /x\^2 \+ 1/, 'the warning should use the no-real-root example');

  for (const warning of LEARN_WARNINGS) {
    assert.ok(warning.title.length > 0, `${warning.key} needs a title`);
    assert.ok(warning.text.length > 100, `${warning.key} text is too short`);
  }
});

test('an unknown method falls back to the default lesson', () => {
  const fallback = getLearnContent('not-a-method');

  assert.equal(fallback.id, 'bisection');
  assert.equal(fallback.name, 'Bisection');
  for (const key of REQUIRED_KEYS) {
    assert.ok(fallback[key] !== undefined, `${key} missing from the fallback lesson`);
  }
});

test('lessons compose the shared labels from the method catalogue', () => {
  for (const method of METHODS) {
    const lesson = getLearnContent(method.id);
    assert.equal(lesson.name, method.name, `${method.id} name should match the catalogue`);
    assert.equal(lesson.formula, method.formula, `${method.id} formula should match the catalogue`);
    assert.equal(lesson.family, method.family, `${method.id} family should match the catalogue`);
    assert.equal(lesson.tag, method.tag, `${method.id} tag should match the catalogue`);
  }
});

test('advantages and failure cases are distinct from limitations', () => {
  for (const lesson of getAllLearnContent()) {
    const overlap = lesson.limitations.filter((item) => lesson.failures.includes(item));
    assert.deepEqual(overlap, [], `${lesson.id} repeats failure cases as limitations`);

    const advantage = lesson.advantages.join(' ').toLowerCase();
    assert.match(advantage, /guarantee|fast|simple|cheap|derivative|converg/, `${lesson.id} advantages`);
  }
});
