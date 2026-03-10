import type { MediaContainer, PlayerStore, PlayerTarget } from '@videojs/core/dom';
import { ContextConsumer } from '@videojs/element/context';
import { noop } from '@videojs/utils/function';
import type { MediaElementConstructor } from '@/ui/media-element';
import type { PlayerContext } from '../player/context';
import type { PlayerConsumer, PlayerConsumerConstructor } from './types';

export type ContainerMixin<Store extends PlayerStore> = <Class extends MediaElementConstructor>(
  BaseClass: Class
) => Class & PlayerConsumerConstructor<Store>;

/**
 * Create a mixin that consumes player context and auto-attaches media elements.
 *
 * @param context - Player context to consume from an ancestor provider.
 */
export function createContainerMixin<Store extends PlayerStore>(context: PlayerContext<Store>): ContainerMixin<Store> {
  return <Class extends MediaElementConstructor>(BaseClass: Class) => {
    class PlayerContainerElement extends BaseClass implements PlayerConsumer<Store>, MediaContainer {
      #detach = noop;
      #contextStore: Store | null = null;

      constructor(...args: any[]) {
        super(...args);

        // Created in the constructor body (after all field initializers) so
        // that #contextStore's private slot exists if the callback fires
        // synchronously — which happens when the element is already connected.
        // The host's controller list keeps the consumer alive; no field needed.
        new ContextConsumer(this, {
          context,
          callback: (value) => {
            this.#contextStore = value ?? null;
            this.#attachMedia();
          },
          subscribe: true,
        });
      }

      get store(): Store | null {
        return this.#contextStore;
      }

      override connectedCallback() {
        super.connectedCallback();
        this.addEventListener('slotchange', this.#onSlotChange);
      }

      override disconnectedCallback() {
        super.disconnectedCallback();
        this.removeEventListener('slotchange', this.#onSlotChange);
        this.#detach();
      }

      #onSlotChange = () => {
        this.#attachMedia();
      };

      #getSlottedMedia(): HTMLMediaElement | null {
        let media = this.querySelector(':scope > [slot=media]');

        if (media?.nodeName === 'SLOT') {
          media = (media as HTMLSlotElement).assignedElements({ flatten: true })[0] ?? null;
        }

        return media as HTMLMediaElement | null;
      }

      #attachMedia() {
        // Prefer the cached context value; fall back to `this.store` which
        // ProviderMixin overrides when both mixins are applied to one element.
        const store = this.#contextStore ?? this.store;
        if (!store) return;

        const media = this.#getSlottedMedia();

        if (!media) {
          this.#detach();
          this.#detach = noop;
          return;
        }

        const target: PlayerTarget = {
          media,
          container: this,
        };

        const hasMediaChanged = store.target?.media !== target.media,
          hasContainerChanged = store.target?.container !== target.container;

        if (hasMediaChanged || hasContainerChanged) {
          this.#detach();
          this.#detach = store.attach(target);
        }
      }
    }

    return PlayerContainerElement;
  };
}
