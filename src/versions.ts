type Revision = {
	session: string;
	path: string;
	text: string;
	time: Date;
	number: number;
};
export class Versions {
	private entries: Revision[] = [];
	private next = 1;
	constructor(
		private limit = 32 * 1024 * 1024,
		private perFile = 20,
	) {}
	list(session: string, path: string) {
		return this.entries.filter((v) => v.session === session && v.path === path);
	}
	prune(ids: string[]) {
		this.entries = this.entries.filter((v) => ids.includes(v.session));
	}
	keep(session: string, path: string, text: string) {
		const previous = this.list(session, path);
		if (previous[0]?.text === text || text.length * 2 > this.limit) return;
		const oldest =
			previous.length >= this.perFile ? previous.at(-1) : undefined;
		let left = this.limit - 2 * text.length;
		this.entries = [
			{ session, path, text, time: new Date(), number: this.next++ },
			...this.entries.filter((v) => {
				if (v === oldest) return false;
				left -= 2 * v.text.length;
				return left >= 0;
			}),
		];
	}
}
