import { describe, expect, it } from 'vitest';
import { classifyDrop } from './dropped';

const f = (name: string, type = '') => new File(['x'], name, { type });

describe('classifyDrop', () => {
  it('takes a video by type or by name', () => {
    expect(classifyDrop([f('a.bin', 'video/mp4')]).kind).toBe('video');
    expect(classifyDrop([f('IMG_0001.MOV')]).kind).toBe('video');
    expect(classifyDrop([f('clip.webm')]).kind).toBe('video');
  });

  it('takes a project file by name or type', () => {
    expect(classifyDrop([f('Ball.kinemat', 'application/zip')]).kind).toBe('project');
    expect(classifyDrop([f('x', 'application/vnd.kinemat+zip')]).kind).toBe('project');
    expect(classifyDrop([f('ball.zip')]).kind).toBe('project'); // renamed by an email client
  });

  it('uses only the first file and refuses anything else', () => {
    const r = classifyDrop([f('first.mp4'), f('second.kinemat')]);
    expect(r.kind === 'video' && r.file.name).toBe('first.mp4');
    expect(classifyDrop([f('notes.txt', 'text/plain')]).kind).toBe('none');
    expect(classifyDrop([]).kind).toBe('none');
    expect(classifyDrop(null).kind).toBe('none');
  });
});
