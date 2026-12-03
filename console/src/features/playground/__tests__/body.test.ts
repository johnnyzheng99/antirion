import { describe, expect, it } from 'vitest';

import {
  addEvent,
  assembleBody,
  buildBody,
  composerErrors,
  emptyAssembled,
  emptyComposer,
  endpointOfPath,
  parseBody,
  splitEvents,
  type StreamEvent,
} from '../body';
import type { Attachment } from '../attachments';

describe('playground bodies', () => {
  it('writes each dialect: system, conversation, parameters', () => {
    const c = {
      ...emptyComposer('chat_completions', 'm'),
      system: 'Be brief.',
      turns: [{ role: 'user' as const, text: 'hi', attachments: [] }],
      temperature: '0.2',
      maxTokens: '64',
      stop: 'END',
    };
    expect(buildBody(c)).toEqual({
      model: 'm',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'hi' },
      ],
      max_tokens: 64,
      stop: ['END'],
      temperature: 0.2,
    });
    expect(buildBody({ ...c, endpoint: 'messages' })).toEqual({
      model: 'm',
      system: 'Be brief.',
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 64,
      stop_sequences: ['END'],
      temperature: 0.2,
    });
    expect(buildBody({ ...c, endpoint: 'responses' })).toEqual({
      model: 'm',
      instructions: 'Be brief.',
      input: 'hi',
      max_output_tokens: 64,
      temperature: 0.2,
    });
    expect(buildBody({ ...c, endpoint: 'embeddings', input: 'a\nb' })).toEqual({
      model: 'm',
      input: ['a', 'b'],
    });
    expect(buildBody({ ...c, endpoint: 'speech', speechInput: 'hi', voice: 'alloy' })).toEqual({
      model: 'm',
      input: 'hi',
      voice: 'alloy',
    });
    expect(
      buildBody({
        ...c,
        endpoint: 'rerank',
        rerankQuery: 'q',
        rerankDocuments: 'a\nb',
        rerankTopN: '2',
      }),
    ).toEqual({ model: 'm', query: 'q', documents: ['a', 'b'], top_n: 2 });
    expect(
      buildBody({
        ...emptyComposer('decisions', '@cf/cloudflare/clef-flash'),
        decisionState: 'x',
        decisionQuestions: '{"urgent":{"type":"noul","instructions":"?"}}',
      }),
    ).toEqual({
      model: 'clef-flash',
      state: 'x',
      questions: { urgent: { type: 'noul', instructions: '?' } },
    });
  });

  it('checks the form before sending', () => {
    const c = emptyComposer('messages', 'm');
    expect(composerErrors(c).turns).toBeDefined();
    expect(composerErrors({ ...c, maxTokens: '' }).maxTokens).toBe('Messages needs a maximum.');
    expect(composerErrors({ ...c, temperature: '3' }).temperature).toBeDefined();
    expect(composerErrors({ ...c, turns: [{ role: 'user', text: 'x', attachments: [] }] })).toEqual({});
  });

  it('reads a body back into the form, or keeps it as JSON when the form cannot say it all', () => {
    const plain = { model: 'm', stream: true, messages: [{ role: 'user', content: 'hello' }] };
    const read = parseBody('chat_completions', plain);
    expect(read.exact).toBe(true);
    expect(read.composer.turns).toEqual([{ role: 'user', text: 'hello', attachments: [] }]);
    expect(read.composer.stream).toBe(true);
    const tools = { ...plain, tools: [{ type: 'function' }] };
    expect(parseBody('chat_completions', tools).exact).toBe(false);
    expect(endpointOfPath('/v1/messages')).toBe('messages');
    expect(endpointOfPath('/v1/images/generations')).toBeNull();
    expect(endpointOfPath('/v1/decisions')).toBe('decisions');
  });

  it('builds attachment parts for each chat dialect', () => {
    const png: Attachment = {
      id: 'a1',
      name: 'shot.png',
      mime: 'image/png',
      kind: 'image',
      data: 'aGVsbG8=',
      size: 5,
    };
    const pdf: Attachment = {
      id: 'a2',
      name: 'spec.pdf',
      mime: 'application/pdf',
      kind: 'document',
      data: 'aGVsbG8=',
      size: 5,
    };
    const mp3: Attachment = {
      id: 'a3',
      name: 'clip.mp3',
      mime: 'audio/mpeg',
      kind: 'audio',
      data: 'aGVsbG8=',
      size: 5,
    };
    const base = {
      ...emptyComposer('chat_completions', 'm'),
      turns: [{ role: 'user' as const, text: 'see', attachments: [png, pdf, mp3] }],
    };
    expect(buildBody(base)).toEqual({
      model: 'm',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'see' },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,aGVsbG8=' } },
            {
              type: 'file',
              file: { filename: 'spec.pdf', file_data: 'data:application/pdf;base64,aGVsbG8=' },
            },
            { type: 'input_audio', input_audio: { data: 'aGVsbG8=', format: 'mp3' } },
          ],
        },
      ],
    });
    const msg = buildBody({ ...base, endpoint: 'messages' });
    expect(msg.messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'see' },
          { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'aGVsbG8=' } },
          {
            type: 'document',
            source: { type: 'base64', media_type: 'application/pdf', data: 'aGVsbG8=' },
            title: 'spec.pdf',
          },
        ],
      },
    ]);
    const resp = buildBody({ ...base, endpoint: 'responses', maxTokens: '16' });
    expect(resp.input).toEqual([
      {
        role: 'user',
        content: [
          { type: 'input_text', text: 'see' },
          { type: 'input_image', image_url: 'data:image/png;base64,aGVsbG8=' },
          { type: 'input_file', filename: 'spec.pdf', file_data: 'data:application/pdf;base64,aGVsbG8=' },
        ],
      },
    ]);
  });

  it('keeps attachments only in the dialect that supports them', () => {
    const audio: Attachment = {
      id: 'a3',
      name: 'clip.wav',
      mime: 'audio/wav',
      kind: 'audio',
      data: 'aGVsbG8=',
      size: 5,
    };
    const c = {
      ...emptyComposer('messages', 'm'),
      turns: [{ role: 'user' as const, text: 'listen', attachments: [audio] }],
    };
    // The Messages dialect has no audio part, so the form refuses to send it.
    expect(composerErrors(c).turns).toMatch(/audio/i);
  });

  it('counts a turn with only attachments as written', () => {
    const png: Attachment = {
      id: 'a1',
      name: 'shot.png',
      mime: 'image/png',
      kind: 'image',
      data: 'aGVsbG8=',
      size: 5,
    };
    const c = {
      ...emptyComposer('chat_completions', 'm'),
      turns: [{ role: 'user' as const, text: '', attachments: [png] }],
    };
    expect(composerErrors(c)).toEqual({});
  });

  it('round-trips attachments through build and parse exactly', () => {
    const png: Attachment = {
      id: 'a1',
      name: 'shot.png',
      mime: 'image/png',
      kind: 'image',
      data: 'aGVsbG8=',
      size: 5,
    };
    const pdf: Attachment = {
      id: 'a2',
      name: 'spec.pdf',
      mime: 'application/pdf',
      kind: 'document',
      data: 'd29ybGQ=',
      size: 5,
    };
    for (const endpoint of ['chat_completions', 'messages', 'responses'] as const) {
      const c = {
        ...emptyComposer(endpoint, 'm'),
        turns: [{ role: 'user' as const, text: 'see attached', attachments: [png, pdf] }],
      };
      const body = buildBody(c);
      const read = parseBody(endpoint, JSON.parse(JSON.stringify(body)));
      expect(read.exact).toBe(true);
      expect(read.composer.turns[0]?.attachments.map((a) => [a.kind, a.mime, a.data])).toEqual([
        ['image', 'image/png', 'aGVsbG8='],
        ['document', 'application/pdf', 'd29ybGQ='],
      ]);
      expect(read.composer.turns[0]?.text).toBe('see attached');
    }
  });

  it('falls back to JSON mode for attachments the form cannot hold', () => {
    const withRemote = {
      model: 'm',
      messages: [
        { role: 'user', content: [{ type: 'image_url', image_url: { url: 'https://x.test/a.png' } }] },
      ],
    };
    expect(parseBody('chat_completions', withRemote).exact).toBe(false);
  });

  it('splits an event stream across reads', () => {
    const first = splitEvents('event: playground\ndata: {"status":200}\n\ndata: {"a"');
    expect(first.events).toEqual([{ event: 'playground', data: { status: 200 } }]);
    const second = splitEvents(`${first.rest}:1}\n\ndata: [DONE]\n\n`);
    expect(second.events).toEqual([{ data: { a: 1 } }, { data: '[DONE]' }]);
    expect(second.rest).toBe('');
  });

  it('assembles streamed answers of every dialect', () => {
    const chat: StreamEvent[] = [
      { data: { choices: [{ delta: { content: 'Hel' } }] } },
      {
        data: {
          choices: [{ delta: { content: 'lo' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 3, completion_tokens: 2 },
        },
      },
      { data: '[DONE]' },
    ];
    const a = chat.reduce(addEvent, emptyAssembled());
    expect(a).toMatchObject({ text: 'Hello', finish: 'stop', usage: { input: 3, output: 2 } });
    const messages: StreamEvent[] = [
      { event: 'message_start', data: { type: 'message_start', message: { usage: { input_tokens: 9 } } } },
      { event: 'content_block_delta', data: { type: 'content_block_delta', delta: { text: 'Hi' } } },
      {
        event: 'message_delta',
        data: { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
      },
    ];
    expect(messages.reduce(addEvent, emptyAssembled())).toMatchObject({
      text: 'Hi',
      finish: 'end_turn',
      usage: { input: 9, output: 1 },
    });
    const responses: StreamEvent[] = [
      { data: { type: 'response.output_text.delta', delta: 'Yo' } },
      {
        data: {
          type: 'response.completed',
          response: { status: 'completed', usage: { input_tokens: 4, output_tokens: 1 } },
        },
      },
    ];
    expect(responses.reduce(addEvent, emptyAssembled())).toMatchObject({ text: 'Yo', finish: 'completed' });
  });

  it('reads whole answers, embeddings and errors', () => {
    const text = () => 'answer';
    expect(
      assembleBody({ choices: [{ finish_reason: 'length' }], usage: { prompt_tokens: 1 } }, text),
    ).toMatchObject({
      text: 'answer',
      finish: 'length',
      usage: { input: 1 },
    });
    expect(assembleBody({ data: [{ embedding: [0.1, 0.2, 0.3] }] }, text).vectors).toEqual({
      count: 1,
      dimensions: 3,
      sample: [0.1, 0.2, 0.3],
    });
    expect(assembleBody({ error: { message: 'no such model' } }, text).error).toBe('no such model');
  });
});
