import { EditPanel, type EditRequest } from '@/components/EditPanel'
import { SourcePicker, type ImageSource } from '@/components/SourcePicker'
import type { Values } from '@/lib/graph'

export type EditSource = ImageSource

type Props = {
  files: string[]
  meta: Record<string, Values>
  source: EditSource | null
  setSource: (s: EditSource | null) => void
  onSubmit: (r: EditRequest) => void
}

export function EditPage({ files, meta, source, setSource, onSubmit }: Props) {
  return (
    <SourcePicker files={files} meta={meta} source={source} setSource={setSource}>
      {source && <EditPanel key={source.src} src={source.src} onSubmit={onSubmit} />}
    </SourcePicker>
  )
}
