# Literal KV Cache sharing / ASTC soft Token compression: DSH kernel + local inference design

Status: **Design documentation, not implemented**. dsh-workplan 3.2.9 only contains the equivalent implementation of plugin level; this article describes another set of projects required to make items 4 and 5 into the original method of the paper. It cannot be accompanied by npm pluginrelease, nor should it be promoted as "completed".

## 1. Why the plugin layer cannot do it

dsh-workplan is Cordis plugin of DSH, the only ones that can be obtained are:

- `llm.stream(GenerateOptions)`: text fields such as provider/model/messages/system/tools;
- `StreamChunk`：text / reasoning / tool-call / block / usage / finish；
- `llm/stream` waterfall: can only read `options` and package `next()`, the main loop requests deep freeze and cannot be rewritten;
- `subagents.startActivation`: promoter session, the prompt is passed;
- `systemPrompt`: spell system prompt.

It cannot get:

- K/V tensor, attention map, position ids of each layer and head;
- The model’s GDN/attention recursive state;
- Put the soft token injection model forward interface.

Latent Briefing needs to solve C1 (high-attention key subset), β (bias correction for missing keys), and C2 (ridge regression reconstruction value) layer by layer, and then write the compressed KV into the worker’s cache; ASTC requires the model’s own cyclic dynamic to determine “which information has been absorbed” and forward the soft token. Both require **in-process access to the model internals**, while DeepSeek API only returns text and usage. So the plugin layer can only do structured briefing + hard fact retention + stable prefix + supplier cache metering (3.2.9 has done it), but cannot do literal KV/soft token.

## 2. Target architecture

```text
┌──────────────────────────────┐
│ DSH Kernel (TypeScript)      │
│  - agent loop                │
│  - subagent orchestration    │
│  - llm service (extended)    │
└──────────────┬───────────────┘
               │ KV handle / soft-token handle (opaque)
┌──────────────▼───────────────┐
│ Local Inference Gateway      │
│  - vLLM / SGLang / custom    │
│  - KV export/import          │
│  - Attention Matching        │
│  - ASTC compressor           │
└──────────────┬───────────────┘
               │ tensors
┌──────────────▼───────────────┐
│ Local Model (weights on GPU) │
│  - Qwen3-14B (Latent Brief)  │
│  - GDN-attention model (ASTC)│
└──────────────────────────────┘
```

Three hard requirements:

1. **Local inference**: The model weights are on the local/controlled GPU, and the process can read the K/V of each layer;
2. **kernel interface**: DSH's llm service and agent loop support the export/import/transfer of "cache handle";
3. **Adapt according to architecture**: Latent Briefing adapts to standard attention (such as Qwen3), ASTC adapts to GDN+attention mixed architecture; not all models can use the same set.

## 3. What needs to be changed in DSH kernel?

### 3.1 extends GenerateOptions

```ts
interface GenerateOptions {
  // Existing fields remain unchanged
  provider: string
  model: string
  messages: Message[]
  system?: string
  tools?: ToolSchema[]
  // New (optional)
  kvCache?: {
    mode: 'none' | 'reuse' | 'export'
    handle?: string // opaque handle, kernel does not parse tensors
    compaction?: 'none' | 'attention-matching' | 'astc'
    budgetTokens?: number
  }
  softTokens?: {
    handle?: string // The soft token handle produced by ASTC
    positions?: number[]
  }
}
```

### 3.2 StreamChunk adds handle event

```ts
type StreamChunk =
  | { type: 'kv-cache'; handle: string; tokens: number; layers: number }
  | { type: 'soft-token'; handle: string; tokens: number }
  |...existing blocks
```

The handle is an **opaque string**, signed by the inference gateway; DSH kernel is only responsible for Save/delivery/expiration, and does not touch the tensor to prevent kernel from being contaminated by model details.

### 3.3 Agent loop

- Each agent/session records its own `kvHandle`;
- When main agent derives subagent, put the "parent trace handle that allows sharing" into `SubagentActivationSpec.contextHandle`;
- When subagent calls the model for the first time, the gateway performs Attention Matching on `contextHandle` and generates KV of the worker;
- After subagent ends, the handle is released by TTL;
- Cross-user/cross-tenant sharing is prohibited; the handle must be bound to the session/tenant and signed.

### 3.4 inference gateway interface (recommended)

```ts
interface KvGateway {
  export(sessionId: string): Promise<{ handle: string; tokens: number; layers: number }>
  compact(input: {
    handle: string
    query: string
    budgetTokens: number
    method: 'attention-matching'
  }): Promise<{ handle: string; tokens: number; keptKeys: number }>
  import(handle: string, targetSessionId: string): Promise<void>
  release(handle: string): Promise<void>
}

interface SoftTokenGateway {
  compress(input: {
    handle: string
    budgetTokens: number
    method: 'astc'
  }): Promise<{ handle: string; softTokens: number; hardTokens: number }>
}
```

### The connection between 3.5 and dsh-workplan

dsh-workplan is still only responsible for "deciding who needs which piece of context at what time", using the structured briefing as a fallback; when kernel provides the `kvCache` capability, plugin can pass the `contextHandle` to the child proxy instead of stuffing the briefing text into the prompt. In this way, plugin does not need to change the model layer, and kernel does not need to know the business semantics of workplan.

## 4. Implementation steps of Latent Briefing

### 4.1 single model, single session KV export/import

- enable KV cache export on local vLLM/SGLang (or custom runner reads `past_key_values`);
- Verify that after exporting → clearing → importing, the logits of the same prompt are consistent with those before clearing (within the tolerance);
- Record KV size/number of layers/number of headers/video memory usage.

### 4.2 Attention Matching Compression

- For each head of each layer, take the attention distribution of the current query;
- Select C1: High attention key subset;
- Estimate β: bias correction for missing keys;
- Solution C2: ridge regression reconstructs value;
- Write back to the worker’s KV cache;
- Verify task accuracy, token savings, and latency after compression.

Qwen3-14B reference scale: 40 layers × 8 KV heads = 320 serial solves; requires GPU video memory and solution time budget.

### 4.3 orchestrator→worker delivery

- main agent trace → compression handle → subagent first request;
- subagent only reads the compressed KV and does not replay the full text;
- subagent's own new KV can continue to be exported to form a chain transfer;
- Failure fallback: When the handle is invalid or the video memory is insufficient, fallback to the text briefing (equivalent implementation of 3.2.9).

## 5. Implementation steps of ASTC

### 5.1 model requirements

- Requires GDN (Gated Delta Network) + attention hybrid architecture, or a model that can expose recursive states;
- Requires training-free "absorbed" determination: utilizes the model's own cycle dynamics, without additional training of the compressor;
- Requires a forward interface that can plug into soft token.

### 5.2 compression process

1. Record the "absorption fraction" of each token during the forward process;
2. Absorbed content → soft token (continuous vector), unabsorbed/exact values → hard token left as is;
3. The compressed sequence continues forward, and the calculation amount of the rear layer decreases, forming a reusable KV;
4. The output is still solved by the original model as token, ensuring readability.

### 5.3 acceptance

- The accuracy of long-range task is not lower than that of uncompressed baseline;
- The number of end-to-end attention pairs decreases (the paper reports the most -50.68%);
- The additional overhead per successful task is much lower than that of the training compressor (the paper reports a 15.4–103.7 times advantage);
- Hard facts (numbers/paths/hashes) are preserved verbatim.

## 6. Project details and deliverables

| phase | Deliverables | Exit conditions |
|---|---|---|
| P0 feasibility | Local inference runthrough, KV export/import demo | Same as prompt logits (within tolerance) |
| P1 single session KV multiplexing | Gateway `export/import/release` | Cross-request reuse is successful and the video memory is controllable |
| P2 Latent Briefing | Attention Matching + sub-proxy delivery | The accuracy does not decrease, token/delay is profitable |
| P3 ASTC | Soft token compression + hard token reserved | The long-range accuracy does not decrease, but the attention ratio decreases. |
| P4 kernelintegration | DSH llm/subagent handle interface | plugin can be used transparently and can be rolled back if it fails. |
| P5 evaluation and reinforcement | benchmark, isolation, TTL, audit | Safety review passed |

## 7. Risks and Constraints

1. **Hardware**: Local GPU, model weights, and inference services are required; the current machine does not have them and cannot be implemented in this round.
2. **Model Binding**: The KV structure is strongly bound to the model architecture/version, and the upgrade model needs to be redone and adapted; it cannot be shared across models.
3. **Security**: KV may contain user privacy; the handle must be bound to tenant/session, encrypted/signed, TTL, and cross-user reuse is prohibited.
4. **Conformance**: Minified KV may alter output; there must be a "fallback to text briefing/full text" safety valve, and no silent degradation.
5. **Cost**: Attention Matching needs to be solved layer by layer and head by head; Qwen3-14B 320 times of serial solving may be more expensive than text summary, and the real taskbenchmark must be used to determine whether it is worth it.
6. **Portability**: Remote API (DeepSeek official) does not provide KV/soft token, the literal scheme is only suitable for self-built inference; plugin must retain the text path.

## 8. Relationship with 3.2.9

- 3.2.9 provides: execution channel determination, expert role context package, RCR routing, soft and hard compression, stable prefix, cache metering;
- This article provides: kernel and inference layer design of literal KV/ASTC, **excluding implementation code**;
- The interfaces of the two are reserved: the plug-in's `contextPacket` is a text fallback; when kernel provides `contextHandle` in the future, plugin can use the handle first at the same decision point, and fall back to the text if it fails, without rewriting the business logic.

## 9. Conclusion

Literal KV Cache sharing and soft token compression within the model cannot be accomplished by "changing plugin": it requires the three-piece set of DSH kernel, local inference gateway, model weight and GPU, and must be adapted according to the model architecture. 3.2.9 Choose an honest plugin-level equivalent implementation, and clearly write down the design, phase, and risks of the literal solution; you should not claim to have completed it before the hardware and kernel conditions are met.
