/**
 * The owner's writing skill, writing-without-tells, as installed
 * (`docs/specs/writing-without-tells.md`): the project's copy of its script
 * keeps the skill's own patterns word for word, and Etsu and Etsu's editor
 * preload a skill that is really there. What the project's copy adds is
 * `prose-lint.test.ts` and `prose-lint-files.test.ts`.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT = join(REPO, 'scripts', 'writing', 'prose_lint.py')
const SKILLS = join(REPO, '.claude', 'skills')
const SKILL_SCRIPT = join(SKILLS, 'writing-without-tells', 'scripts', 'prose_lint.py')
const AGENTS = join(REPO, '.claude', 'agents')

describe('the project copy of prose_lint.py', () => {
  it("keeps the skill's own patterns word for word", () => {
    const block = (path: string) => {
      const text = readFileSync(path, 'utf8')
      const from = text.indexOf('# Fatal in the first two sentences of a piece.')
      const to = text.indexOf('\n', text.indexOf('CLOSERS = '))
      expect(from).toBeGreaterThan(-1)
      return text.slice(from, to)
    }
    expect(block(SCRIPT)).toBe(block(SKILL_SCRIPT))
  })
})

/** The names under a definition's `skills:` field, read as the YAML list Claude Code documents. */
function preloaded(definition: string): string[] {
  const front = definition.split('\n---')[0] ?? ''
  const at = front.search(/^skills:[ \t]*$/mu)
  if (at < 0) return []
  const out: string[] = []
  for (const line of front.slice(at).split('\n').slice(1)) {
    const item = /^[ \t]+-[ \t]+(\S+)[ \t]*$/u.exec(line)
    if (!item) break
    out.push(item[1] ?? '')
  }
  return out
}

describe('the writing skill is installed and preloaded', () => {
  it('Etsu and Etsu’s editor preload writing-without-tells', () => {
    for (const role of ['etsu', 'etsu-editor']) {
      expect(preloaded(readFileSync(join(AGENTS, `${role}.md`), 'utf8'))).toContain(
        'writing-without-tells'
      )
    }
  })

  it('every skill a definition preloads is a skill folder of that name', () => {
    for (const file of readdirSync(AGENTS).filter((f) => f.endsWith('.md'))) {
      for (const name of preloaded(readFileSync(join(AGENTS, file), 'utf8'))) {
        const skill = join(SKILLS, name, 'SKILL.md')
        expect(existsSync(skill), `${file} preloads ${name}`).toBe(true)
        expect(readFileSync(skill, 'utf8')).toMatch(new RegExp(`^---\\nname: ${name}\\n`, 'u'))
      }
    }
  })

  it('reads a skills list as the documented YAML list', () => {
    const made = '---\nname: x\nskills:\n  - one-skill\n  - two-skill\ncolor: red\n---\nBody.\n'
    expect(preloaded(made)).toEqual(['one-skill', 'two-skill'])
    expect(preloaded('---\nname: x\n---\nskills:\n  - in-the-body\n')).toEqual([])
  })
})
