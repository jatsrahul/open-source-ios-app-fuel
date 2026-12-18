// A sample conversation for screenshots (?chat=demo): a confirm card and a summary card.
export function demoChat() {
  return {
    chat: true,
    messages: [
      { id: 'd3', role: 'user', text: 'how was my week?' },
      { id: 'd4', role: 'bot', text: 'Here is your last 7 days.', tag: 'Apple Intelligence' },
      { id: 'd5', role: 'card', kind: 'summary', days: 7 },
      { id: 'd1', role: 'user', text: 'had 2 rotis, dal and paneer bhurji for dinner and a small cig after' },
      { id: 'd2', role: 'card', kind: 'confirm', source: 'ai', state: 'pending', userText: 'had 2 rotis, dal and paneer bhurji for dinner and a small cig after',
        actions: [{ name: 'log_food', args: { items: [{ name: 'Roti', qty: 2 }, { name: 'Dal', qty: 1 }, { name: 'Paneer bhurji', qty: 1 }], slot: 'Dinner' } },
          { name: 'log_tracker', args: { tracker: 'Cigarettes', amount: 1, variant: 'small' } }] }
    ]
  }
}
